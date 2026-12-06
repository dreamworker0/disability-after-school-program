/**
 * ocrDocument — 비영리 증빙 서류 OCR (Gemini API)
 */
import { onCall, HttpsError } from "firebase-functions/v2/https";
import { getFirestore } from "firebase-admin/firestore";
import { defineSecret } from "firebase-functions/params";
import { checkRateLimitByUid } from "../utils/rateLimit";
import { RATE_LIMITS, MAX_BASE64_SIZE } from "../utils/constants";
import { analyzeOrgDocument, downloadFileAsBase64 } from "../utils/orgDocumentOcr";

const geminiApiKey = defineSecret("GEMINI_API_KEY");

/**
 * storagePath 다운로드 인가 검증.
 * Admin SDK 다운로드는 Storage 보안 규칙을 우회하므로, 함수에서 직접 재검증한다.
 * `organizations/{orgId}/**` 경로만 허용하고, storage.rules 의 read 규칙과 동일하게
 * superAdmin · 해당 기관 소속 · 그 기관 신청자 본인만 접근을 허용한다.
 * (검증이 없으면 임의 인증 사용자가 타 기관 증빙서류를 OCR 로 읽어낼 수 있음 — IDOR)
 */
async function assertStoragePathAuthorized(
    storagePath: string,
    uid: string,
    role: unknown,
    orgId: unknown,
): Promise<void> {
    // 경로 탈출/절대경로 차단
    if (storagePath.includes("..") || storagePath.startsWith("/")) {
        throw new HttpsError("permission-denied", "허용되지 않은 파일 경로입니다.");
    }
    const match = storagePath.match(/^organizations\/([^/]+)\//);
    if (!match) {
        throw new HttpsError("permission-denied", "허용되지 않은 파일 경로입니다.");
    }
    const pathOrgId = match[1];

    // superAdmin: 플랫폼 승인 심사용 — 모든 기관 증빙 열람 허용
    if (role === "superAdmin") return;
    // 해당 기관 소속 멤버 (claims)
    if (typeof orgId === "string" && orgId === pathOrgId) return;
    // 그 기관 신청자 본인 (아직 claims 가 없는 신청 단계 — storage.rules fallback 과 동일)
    const orgSnap = await getFirestore().collection("organizations").doc(pathOrgId).get();
    if (orgSnap.exists && orgSnap.data()?.applicantUid === uid) return;

    throw new HttpsError("permission-denied", "이 파일에 접근할 권한이 없습니다.");
}

export const ocrDocument = onCall(
    {
        region: "asia-northeast3",
        timeoutSeconds: 120,
        memory: "512MiB",
        enforceAppCheck: true,
        minInstances: 0, // 상시 워밍 512MiB 인스턴스가 Cloud Run 비용 1위였음(2026-06-27 제거). 재도입 금지.
        concurrency: 5,
        secrets: [geminiApiKey],
    },
    async (request) => {
        if (!request.auth) {
            throw new HttpsError("unauthenticated", "로그인이 필요합니다.");
        }

        // Rate Limiting: 사용자당 분당 3회
        await checkRateLimitByUid("ocrDocument", request.auth.uid, RATE_LIMITS.ocrDocument.max, RATE_LIMITS.ocrDocument.windowSec);

        const { storagePath, imageBase64, mimeType, orgName } = request.data;

        if (!storagePath && !imageBase64) {
            throw new HttpsError("invalid-argument", "storagePath 또는 imageBase64가 필요합니다.");
        }

        // imageBase64 크기 제한 (~5MB 원본 = ~6.67MB base64)
        if (imageBase64 && imageBase64.length > MAX_BASE64_SIZE) {
            throw new HttpsError("invalid-argument", "이미지 크기가 너무 큽니다 (최대 5MB).");
        }

        try {
            let base64Data: string;
            let fileMimeType: string;

            if (imageBase64) {
                base64Data = imageBase64;
                fileMimeType = mimeType || "image/jpeg";
            } else {
                // Admin SDK 다운로드는 Storage 규칙을 우회하므로 경로 인가를 먼저 검증한다.
                await assertStoragePathAuthorized(
                    storagePath,
                    request.auth.uid,
                    request.auth.token.role,
                    request.auth.token.orgId,
                );
                const downloaded = await downloadFileAsBase64(storagePath);
                base64Data = downloaded.base64;
                fileMimeType = downloaded.mimeType;
            }

            const result = await analyzeOrgDocument(base64Data, fileMimeType, orgName, geminiApiKey.value());

            return result;
        } catch (error: unknown) {
            console.error("OCR 오류:", (error as Error).message);
            throw new HttpsError("internal", "서류 인식에 실패했습니다.");
        }
    }
);
