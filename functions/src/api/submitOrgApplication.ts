import { onCall, HttpsError, CallableRequest } from "firebase-functions/v2/https";
import { getFirestore, FieldValue } from "firebase-admin/firestore";
import { getStorage } from "firebase-admin/storage";
import { v4 as uuidv4 } from "uuid";
import { log, wrapHandler } from "../utils/helpers";
import { checkGlobalRateLimit, checkRateLimitByUid, clientIpOf } from "../utils/rateLimit";
import { getRateLimits, MAX_BASE64_SIZE } from "../utils/constants";
import { maskEmail } from "../utils/maskPii";
import { TERMS_VERSION, PRIVACY_VERSION } from "../utils/legalVersions";
import { checkAgreements } from "../utils/legalConsent";
import { analyzeOrgDocument, type OcrResult } from "../utils/orgDocumentOcr";
import { screenOrgDocument, shouldBlockApplication, type ScreeningResult } from "../utils/orgDocumentScreening";
import { ANTHROPIC_API_KEY, GEMINI_API_KEY, aiKeys } from "../utils/secretParams";

/** 신청자가 화면에서 실제로 동의한 내용 (개인정보보호법 제22조 동의 증빙) */
interface AgreementsPayload {
    terms: boolean;
    privacy: boolean;
    termsVersion: string;
    privacyVersion: string;
}

interface SubmitApplicationPayload {
    orgName: string;
    applicantName: string;
    applicantEmail: string;
    applicantPhone: string;
    message: string;
    imageBase64: string; // Base64 인코딩된 이미지 문자열 (data:image/jpeg;base64, 부분 제외)
    imageMimeType: string; // 예: "image/jpeg", "application/pdf"
    agreements: AgreementsPayload;
}

/**
 * 입력 상한·허용 목록 — 비로그인 공개 엔드포인트라 상한이 없으면 누구나 임의 크기 문서를 만들 수 있다.
 * (주간활동 앱은 zod 스키마로 같은 상한을 건다. 이 앱 functions 에는 zod 의존성이 없어 직접 검사한다.)
 */
const FIELD_MAX_LENGTH = {
    orgName: 200,
    applicantName: 100,
    applicantEmail: 320,
    applicantPhone: 40,
    message: 2000,
} as const;

/**
 * imageMimeType 은 Storage 객체의 contentType 으로 그대로 저장된다. 비인증 호출자가
 * text/html·image/svg+xml 같은 값을 정할 수 있으면 증빙서류 경로에 브라우저가 문서로
 * 렌더하는 파일을 올릴 수 있다. 앱은 이미지를 JPEG 로, PDF 는 원본으로 보낸다(useOrgApplication.ts).
 */
const ALLOWED_MIME_TYPES = new Set(["image/jpeg", "image/png", "image/webp", "application/pdf"]);

/**
 * 인터넷 주소처럼 보이는가. 기관명·신청자 이름은 승인 알림톡(공식 카카오 채널)·메일 본문에 그대로
 * 들어간다. 연락처는 검증하지 않으므로, 주소를 넣으면 남의 번호로 공식 채널 낚시 문자를 보낼 수 있다
 * (2026-12 보안 점검). 기관명에 주소가 들어갈 일은 없으므로 막는다.
 */
export function looksLikeUrl(value: string): boolean {
    return /(https?:|:\/\/|www\.|\.(com|net|org|kr|io|me|ly|xyz|site|link|app|shop|top|click)(\b|\/))/i.test(value);
}

/** 휴대폰 번호인가 (010·011·016~019, 하이픈 등 구분자는 무시) — 승인 알림톡을 받을 수 있는 번호만 접수한다 */
function isMobilePhoneNumber(value: string): boolean {
    return /^01[016789]\d{7,8}$/.test(value.replace(/[^0-9]/g, ""));
}

/**
 * 증빙서류 사전 판별 — OCR 후 접수 가능 여부를 판정한다.
 * OCR 자체가 실패하면 **접수를 막지 않는다**(null 반환): AI 장애로 정상 기관의 신청이
 * 통째로 막히는 쪽이, 이상한 서류 몇 건이 pending 으로 들어오는 것보다 나쁘다.
 */
async function screenDocument(
    base64Data: string,
    mimeType: string,
    orgName: string,
    emailForLog: string,
): Promise<{ ocr: OcrResult; screening: ScreeningResult } | null> {
    try {
        const ocr = await analyzeOrgDocument(base64Data, mimeType, orgName, aiKeys());
        return { ocr, screening: screenOrgDocument(ocr, orgName) };
    } catch (err) {
        log("WARNING", "submitOrgApplication", "증빙서류 사전 판별 실패 → 검증 없이 접수 진행", {
            email: emailForLog,
            error: (err as Error).message,
        });
        return null;
    }
}

/**
 * submitOrgApplication
 * 기관 가입 신청서 및 비영리 증빙서류 업로드 (익명 로그인 대체용)
 * 미가입 사용자가 호출하므로 request.auth 검사를 생략하지만,
 * 이메일·IP·전역 3겹 Rate Limit(failClosed)으로 스팸·비용 남용을 막는다.
 *
 * 업로드 전에 서류를 OCR 로 판별해, 비영리 증빙이 **명백히 아닌 경우 접수 자체를 거부**한다
 * (`utils/orgDocumentScreening.ts`). 판별이 애매하면 종전대로 접수되어 superAdmin 이 검토한다.
 * 차단된 신청은 Storage 업로드도, organizations 문서 생성도 하지 않는다.
 */
export const submitOrgApplication = onCall(
    {
        region: "asia-northeast3",
        memory: "512MiB",
        // OCR(AI) 호출이 들어와 60s 로는 콜드스타트 + 분석에 빠듯하다 (ocrDocument 와 동일하게 120s).
        timeoutSeconds: 120,
        // 로그인 전 공개 엔드포인트 — App Check 로 봇 차단 (디버그 토큰 등록 완료 2026-06-11)
        enforceAppCheck: true,
        secrets: [ANTHROPIC_API_KEY, GEMINI_API_KEY],
    },
    wrapHandler("submitOrgApplication", async (request: CallableRequest<Partial<SubmitApplicationPayload>>) => {
        const payload = request.data;

        // 1. 필수 값 검증
        if (!payload.orgName || !payload.applicantName || !payload.applicantEmail || !payload.applicantPhone) {
            throw new HttpsError("invalid-argument", "필수 입력 항목이 누락되었습니다.");
        }
        if (!payload.imageBase64 || !payload.imageMimeType) {
            throw new HttpsError("invalid-argument", "증빙서류 이미지 데이터가 누락되었습니다.");
        }
        for (const [field, max] of Object.entries(FIELD_MAX_LENGTH)) {
            const value = payload[field as keyof typeof FIELD_MAX_LENGTH];
            if (value !== undefined && (typeof value !== "string" || value.length > max)) {
                throw new HttpsError("invalid-argument", "입력값이 너무 길거나 형식이 올바르지 않습니다.");
            }
        }
        if (looksLikeUrl(payload.orgName) || looksLikeUrl(payload.applicantName)) {
            throw new HttpsError("invalid-argument", "기관명과 신청자 이름에는 인터넷 주소를 넣을 수 없습니다.");
        }
        // 승인되면 초대 코드가 이 번호로 카카오 알림톡으로 간다 — 유선 번호로는 받을 수 없다.
        // 클라이언트(useOrgApplication.isMobilePhoneNumber)와 같은 규칙. 문구는 사용자에게 그대로 보인다.
        if (!isMobilePhoneNumber(payload.applicantPhone)) {
            throw new HttpsError(
                "invalid-argument",
                "휴대폰 번호(010으로 시작)를 입력해 주세요. 승인되면 초대 코드를 카카오톡으로 보내 드립니다."
            );
        }
        if (typeof payload.imageBase64 !== "string" || payload.imageBase64.length > MAX_BASE64_SIZE) {
            throw new HttpsError("invalid-argument", "이미지 크기가 너무 큽니다 (최대 5MB).");
        }
        if (!ALLOWED_MIME_TYPES.has(payload.imageMimeType)) {
            throw new HttpsError("invalid-argument", "지원하지 않는 파일 형식입니다. JPG·PNG·PDF 파일을 올려 주세요.");
        }

        // 1-2. 약관·개인정보 동의 검증 (클라이언트 버튼 disabled 는 우회 가능하므로 서버가 최종 판정)
        const consentCheck = checkAgreements(payload.agreements);
        if (!consentCheck.ok) {
            throw new HttpsError(
                "failed-precondition",
                consentCheck.reason === "missing"
                    ? "이용약관과 개인정보 처리방침에 모두 동의해야 신청할 수 있습니다."
                    // 구버전 번들이 옛 문서를 보여준 채 받은 동의는 증빙이 되지 않는다 → 새로고침 후 재동의 유도.
                    : "약관 또는 개인정보 처리방침이 개정되었습니다. 페이지를 새로고침한 뒤 변경된 내용을 확인하고 다시 신청해주세요."
            );
        }

        const email = payload.applicantEmail.trim().toLowerCase();
        // log("ERROR", ...) 의 extra 는 Cloud Logging 뿐 아니라 Discord 웹훅(국외)으로도 전달된다.
        // 오류 추적에는 마스킹된 값으로 충분하므로 평문 이메일을 넘기지 않는다.
        const emailForLog = maskEmail(email);

        // 2. Rate Limit — 2단계.
        //   (a) 서류 판별(=AI 호출) 자체의 남용 방지. 오제출로 반려된 시도도 여기에 포함되므로
        //       (b)보다 넉넉하게 잡아, 서류를 두어 번 잘못 올린 신청자가 잠기지 않게 한다.
        //   (b) 실제 접수 건수 제한 — 판별을 통과한 신청에만 적용한다(아래).
        // checkRateLimitByUid는 원래 uid 기반이지만, 이메일을 uid처럼 활용하여 제한
        //
        // (a) 는 세 겹이다 — 이메일은 공격자가 정하는 값이라 이메일 키 하나로는 상한이 없는 것과 같다.
        //   ① 이메일 → ② IP → ③ 전역(일 상한). **좁은 키 → 넓은 키 순서**여야 한다: 전역을 먼저 세면
        //   좁은 키에서 거부될 요청도 전역 카운터를 소비해, 한 IP 의 반복 호출만으로 그날 정상 신청이
        //   전면 차단된다(상한이 서비스 거부 수단이 됨). 모두 failClosed — 레이트리밋 저장소 장애 창이
        //   곧 무제한 AI 비용·운영자 알림 스팸 창이 되므로 가용성보다 차단을 택한다(주간활동과 동일).
        const failClosed = { failClosed: true } as const;
        const screenRl = await getRateLimits("submitOrgApplicationScreen");
        await checkRateLimitByUid("submitOrgApplicationScreen", email, screenRl.max, screenRl.windowSec, failClosed);

        const ipRl = await getRateLimits("submitOrgApplicationIp");
        await checkRateLimitByUid(
            "submitOrgApplicationIp",
            clientIpOf(request.rawRequest),
            ipRl.max,
            ipRl.windowSec,
            failClosed,
        );

        const globalRl = await getRateLimits("submitOrgApplicationGlobal");
        await checkGlobalRateLimit("submitOrgApplication", globalRl.max, globalRl.windowSec, failClosed);

        try {
            const db = getFirestore();
            const storage = getStorage();
            const bucket = storage.bucket(); // 프로젝트 기본 버킷 (ID 하드코딩 금지 — utils/serviceUrls.ts 주석 참고)

            const orgName = payload.orgName.trim();

            // 3. Base64 이미지 디코딩
            let fileBuffer: Buffer;
            let base64Data: string;
            try {
                // data: URI prefix가 섞여 왔을 경우를 대비한 안전 제거 정규식
                base64Data = payload.imageBase64.replace(/^data:([A-Za-z-+/]+);base64,/, '');
                fileBuffer = Buffer.from(base64Data, "base64");
            } catch (bufferErr) {
                log("ERROR", "submitOrgApplication", "이미지 디코딩 실패", { email: emailForLog, error: (bufferErr as Error).message });
                throw new HttpsError("invalid-argument", "잘못된 이미지 형식입니다.");
            }

            // 파일 용량 초과 검증 (5MB 제한)
            if (fileBuffer.byteLength > 5 * 1024 * 1024) {
                throw new HttpsError("out-of-range", "파일 크기는 5MB를 초과할 수 없습니다.");
            }

            // 4. 증빙서류 사전 판별 — 업로드·문서 생성보다 **먼저** 한다.
            //    차단된 신청은 Storage 에 파일도 남기지 않아야 하고(불필요한 개인정보 보관),
            //    organizations 문서도 만들지 않아야 한다(superAdmin 검토 목록 오염 방지).
            const screened = await screenDocument(base64Data, payload.imageMimeType, orgName, emailForLog);

            if (screened && shouldBlockApplication(screened.screening)) {
                log("WARNING", "submitOrgApplication", "비영리 증빙 불충족 → 접수 거부", {
                    email: emailForLog,
                    orgName,
                    code: screened.screening.code,
                    documentCategory: screened.ocr.documentCategory,
                    entityType: screened.ocr.entityType,
                });
                // failed-precondition: 입력 형식이 아니라 '서류 요건 미충족'이라는 뜻.
                // details.code 로 클라이언트가 안내 문구·재업로드 유도를 분기한다.
                throw new HttpsError("failed-precondition", screened.screening.message, {
                    code: screened.screening.code,
                    documentType: screened.ocr.documentType,
                    extractedName: screened.ocr.extractedName,
                });
            }

            // 5. 접수 건수 Rate Limit: 동일 이메일로 1시간에 3회 (무단 반복 요청 방지)
            await checkRateLimitByUid("submitOrgApplication", email, 3, 3600, { failClosed: true });

            // 6. 새 기관 문서 ID 생성 (사전 발급)
            const orgRef = db.collection("organizations").doc();
            const orgId = orgRef.id;

            const isPdf = payload.imageMimeType === "application/pdf";
            const ext = isPdf ? "pdf" : "jpg";
            const filePath = `organizations/${orgId}/uniqueNumberImage.${ext}`;
            const file = bucket.file(filePath);

            log("INFO", "submitOrgApplication", "Uploading image", { email: emailForLog, orgId, size: fileBuffer.byteLength });

            // Firebase Storage Read를 위한 임시 다운로드 토큰 생성 (Client SDK URL과 동일한 형식)
            const token = uuidv4();
            await file.save(fileBuffer, {
                metadata: {
                    contentType: payload.imageMimeType,
                    metadata: {
                        firebaseStorageDownloadTokens: token,
                    },
                },
            });

            // Firebase Storage Download URL 생성
            const bucketName = bucket.name;
            const uniqueNumberImageUrl = `https://firebasestorage.googleapis.com/v0/b/${bucketName}/o/${encodeURIComponent(filePath)}?alt=media&token=${token}`;

            // 7. Firestore 문서 생성
            const now = FieldValue.serverTimestamp();
            // 사전 판별 결과를 문서에 남긴다 — superAdmin 신청 관리 화면의 검토 보조용이다.
            // autoApproveOrgApplication 트리거는 이 값을 판정에 쓰지 않고 항상 다시 OCR 한다
            // (문서 필드는 출처를 보장할 수 없으므로 — 트리거 헤더 🔒 참고). 판별이 실패했으면 필드를 비워 둔다.
            const screeningFields: Record<string, unknown> = screened
                ? {
                    aiVerifyDetail: {
                        documentType: screened.ocr.documentType,
                        uniqueNumber: screened.ocr.uniqueNumber,
                        extractedName: screened.ocr.extractedName,
                        nameMatch: screened.ocr.nameMatch,
                        address: screened.ocr.address,
                        documentCategory: screened.ocr.documentCategory,
                        entityType: screened.ocr.entityType,
                    },
                    screening: {
                        verdict: screened.screening.verdict,
                        code: screened.screening.code,
                        checkedAt: now,
                    },
                    uniqueNumber: screened.ocr.uniqueNumber || "",
                    address: screened.ocr.address || "",
                }
                : {};

            await orgRef.set({
                name: orgName,
                applicantName: payload.applicantName.trim(),
                applicantEmail: email,
                applicantPhone: payload.applicantPhone.trim(),
                applicantUid: "anonymous-app", // 익명 로그인 대체 플래그
                message: payload.message ? payload.message.trim() : "",
                status: "pending",
                aiVerified: false, // 최종 확정은 autoApproveOrgApplication 트리거가 한다
                uniqueNumberImageUrl,
                ...screeningFields,
                // 동의 증빙 — 어느 버전의 문서에 동의했는지까지 남겨야 나중에 증명할 수 있다.
                // 시각은 클라이언트 시계를 믿지 않고 서버 타임스탬프를 쓴다.
                // 기관 탈퇴 시 기관 문서와 함께 파기된다(개인정보 최소보유 원칙 — autoPurgeOrgs).
                consents: {
                    terms: { agreed: true, version: TERMS_VERSION, agreedAt: now },
                    privacy: { agreed: true, version: PRIVACY_VERSION, agreedAt: now },
                },
                createdAt: now,
                updatedAt: now,
            });

            log("INFO", "submitOrgApplication", "신청 완료", { orgId, email: emailForLog });

            return {
                success: true,
                orgId,
                uniqueNumberImageUrl,
            };
        } catch (err: unknown) {
            // 요건 미충족(서류 반려·용량 초과 등)은 사용자에게 이유가 그대로 전달돼야 한다.
            // 여기서 internal 로 덮으면 "시스템 오류"만 보이고 무엇을 고쳐야 할지 알 수 없다.
            if (err instanceof HttpsError) throw err;
            log("ERROR", "submitOrgApplication", "업로드 또는 저장 처리 중 시스템 오류", {
                email: emailForLog,
                error: (err as Error).message,
                stack: (err as Error).stack,
            });
            throw new HttpsError("internal", "신청을 처리하는 중에 시스템 오류가 발생했습니다.");
        }
    })
);
