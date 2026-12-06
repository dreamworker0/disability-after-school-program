/**
 * autoApproveOrgApplication — 신규 기관 신청 자동 승인 (OCR 기반, 엄격 기준)
 *
 * submitOrgApplication 이 status:"pending" 문서를 생성하면 이 트리거가 증빙서류를 OCR 분석해
 * **엄격한 조건을 모두 만족할 때만** 자동 승인한다. 하나라도 불충족이면 status:"pending" 을 유지해
 * superAdmin 이 신청 관리 화면에서 수동 검토한다 (자동 거절은 하지 않는다 — fail-safe).
 *
 * 자동 승인 조건 (AND):
 *   1. 서류상 기관명 = 신청 기관명 (nameMatch)
 *   2. 고유번호(사업자/고유) 추출됨
 *   3. 비영리 문서로 판별됨 (고유번호증 또는 비영리 키워드/사업자번호 점수)
 *   4. 동일 고유번호의 pending/approved 기관이 존재하지 않음 (중복 방지)
 *
 * ⚠️ 멱등성·경합: onDocumentCreated 는 at-least-once 이므로 같은 생성 이벤트가 두 번 전달될 수 있고,
 *    OCR 중 superAdmin 이 수동 승인할 수도 있다. 이벤트 스냅샷만 믿고 승인하면 초대코드가 덮어써지고
 *    비멱등 알림톡이 중복 발송된다. 따라서 승인 확정은 **트랜잭션 안에서 라이브 문서를 재확인**하고
 *    (status 가 여전히 pending 일 때만) 확정하며, 중복 고유번호 검사도 같은 트랜잭션에서 수행해
 *    동시 신청 경합까지 직렬화한다. 비멱등 발송은 트랜잭션이 실제로 승인을 성사시킨 실행에서만 1회 한다.
 *    (cloud-functions 룰 §3.4 — 경합 가능한 쓰기는 runTransaction 안에서 재조회 후 검증)
 *
 * ⚠️ 자동 승인은 2026-06 대규모 리팩터에서 제거됐던 기능을, 엄격 기준(이름 불일치 시 승인 안 함)으로
 *    2026-07-22 재도입한 것이다. 예전 코드처럼 nameMatch 조건을 완화하지 말 것.
 *
 * 📌 2026-08-13부터 접수 단계(submitOrgApplication)가 같은 서류를 먼저 OCR 해 **명백한 비영리
 *    미증빙은 문서 생성 전에 차단**한다(`utils/orgDocumentScreening.ts`). 그래서 여기 도달하는 문서는
 *    '비영리 확정' 또는 '판단 애매'뿐이다. 판별 기준(isNonProfitDocument)은 두 경로가 같은 모듈을 공유한다.
 *
 * 🔒 2026-10-07: 문서에 적힌 aiVerifyDetail 을 **재사용하지 않는다** — 항상 서버가 올린 증빙을 직접 OCR 한다.
 *    예전에는 접수 때 저장된 aiVerifyDetail 을 되살려 Gemini 호출을 1회로 줄였지만, 이 트리거 입장에서
 *    그 값은 "문서 필드"일 뿐 누가 썼는지 보장되지 않는다. 클라이언트가 organizations 문서를 직접 만들 수
 *    있던 시기에는 nameMatch:true 등을 위조한 문서가 그대로 자동 승인돼, 문서에 적힌 임의 전화번호·이메일로
 *    공식 승인 알림톡·메일이 나갔다. 규칙으로 생성을 막았어도(firestore.rules organizations create) 판정
 *    근거는 서버가 직접 만든 값만 쓴다 — 주간활동 앱과 같은 방식. 비용은 신청 1건당 Gemini 1회 추가.
 *    증빙 경로도 반드시 이 기관 폴더(organizations/{orgId}/) 안이어야 한다(Admin SDK 다운로드는 규칙 우회).
 */
import { onDocumentCreated } from "firebase-functions/v2/firestore";
import { getFirestore, FieldValue } from "firebase-admin/firestore";
import { analyzeOrgDocument, downloadFileAsBase64, parseOrgStoragePath } from "../utils/orgDocumentOcr";
import { isNonProfitDocument } from "../utils/orgDocumentScreening";
import { sendApprovalSideEffects } from "../utils/sendApprovalSideEffects";
import { GEMINI_API_KEY, GMAIL_APP_PASSWORD, ALIMTALK_PROXY_TOKEN } from "../utils/secretParams";
import { captureError } from "../utils/sentry";

import { allocateInviteCode, inviteCodeFields } from "../utils/inviteCode";

/**
 * Storage 다운로드 URL → 객체 경로. 이미 경로 형태면 그대로 반환.
 * 예: https://firebasestorage.googleapis.com/v0/b/<bucket>/o/organizations%2F{id}%2Fx.jpg?alt=media&token=..
 *   → organizations/{id}/x.jpg
 */
function extractStoragePath(urlOrPath: string): string {
    const marker = "/o/";
    const idx = urlOrPath.indexOf(marker);
    if (idx < 0) return urlOrPath;
    const encoded = urlOrPath.slice(idx + marker.length).split("?")[0];
    return decodeURIComponent(encoded);
}

export const autoApproveOrgApplication = onDocumentCreated(
    {
        document: "organizations/{orgId}",
        region: "asia-northeast3",
        memory: "512MiB",
        timeoutSeconds: 120,
        // minInstances 미지정 = 0 유지 (상시 워밍 512MiB 재도입 금지 — do-not-reintroduce R4)
        secrets: [GEMINI_API_KEY, GMAIL_APP_PASSWORD, ALIMTALK_PROXY_TOKEN],
    },
    async (event) => {
        const snap = event.data;
        const orgId = event.params.orgId;
        const after = snap?.data();
        if (!after) return;

        // 신규 pending 신청만 대상. 이미 결정났거나(승인/거절/탈퇴) 검증 완료면 무시.
        if (after.status !== "pending") return;
        if (after.aiVerified === true) return;

        const imageUrl = after.uniqueNumberImageUrl as string | undefined;
        if (!imageUrl) {
            // 증빙 없음 → 자동 판별 불가. pending 유지, superAdmin 수동 검토.
            console.log(`[AutoApprove] 증빙서류 없음 → pending 유지: ${orgId}`);
            return;
        }

        const orgName = (after.name as string) || "";
        const db = getFirestore();

        try {
            // 값싼 라이브 사전 확인 — 재전달/수동 승인이 이미 처리한 건이면 OCR 비용 없이 조기 종료.
            // (권위 있는 멱등성 보장은 아래 트랜잭션이 담당)
            const pre = await db.doc(`organizations/${orgId}`).get();
            const preData = pre.data();
            if (!preData || preData.status !== "pending" || preData.aiVerified === true) {
                console.log(`[AutoApprove] 이미 처리됨/대상 아님 → 스킵: ${orgId}`);
                return;
            }

            // 증빙 경로는 **반드시 이 기관 폴더 안**이어야 한다. 아래 다운로드는 Admin SDK 라
            // Storage 규칙을 우회하므로, 문서 필드가 타 기관 증빙을 가리키면 그 OCR 결과로 승인될 수 있다.
            const storagePath = extractStoragePath(imageUrl);
            if (parseOrgStoragePath(storagePath) !== orgId) {
                console.warn(`[AutoApprove] 기관 폴더 밖 증빙 경로 → OCR 중단, pending 유지: ${orgId}`);
                return;
            }

            // 문서의 aiVerifyDetail 은 판정에 쓰지 않는다(헤더 🔒 참고) — 항상 직접 OCR.
            const { base64, mimeType } = await downloadFileAsBase64(storagePath);
            const ocr = await analyzeOrgDocument(base64, mimeType, orgName, GEMINI_API_KEY.value());

            // OCR 결과는 승인 여부와 무관하게 항상 기록 → 수동 검토 보조 + 재분석 결과 제공.
            const detailUpdate: Record<string, unknown> = {
                aiVerified: ocr.aiVerified,
                aiVerifyDetail: {
                    documentType: ocr.documentType,
                    uniqueNumber: ocr.uniqueNumber,
                    extractedName: ocr.extractedName,
                    nameMatch: ocr.nameMatch,
                    address: ocr.address,
                    documentCategory: ocr.documentCategory,
                    entityType: ocr.entityType,
                },
                uniqueNumber: ocr.uniqueNumber || "",
                address: ocr.address || "",
            };

            const nonProfit = isNonProfitDocument(ocr.documentType, ocr.uniqueNumber, ocr.extractedName, orgName);
            // 엄격 기준: nameMatch(=ocr.aiVerified) + 고유번호 + 비영리. 하나라도 불충족이면 pending 유지.
            const wantApprove = ocr.aiVerified && nonProfit;

            // 승인 확정은 트랜잭션으로: 라이브 상태 재확인(멱등성) + 중복 고유번호 재확인(경합 직렬화) + 문서 쓰기.
            // 트랜잭션 콜백은 재시도될 수 있으므로 내부에서는 순수 Firestore read/write 만 수행한다(외부 I/O 금지).
            const outcome = await db.runTransaction(async (tx) => {
                const ref = db.doc(`organizations/${orgId}`);
                const cur = await tx.get(ref);
                if (!cur.exists) return { approved: false as const };
                // 재전달/수동 승인이 이미 상태를 바꿨으면 중단 (비멱등 발송·초대코드 덮어쓰기 방지)
                if (cur.data()?.status !== "pending") return { approved: false as const };

                if (!wantApprove) {
                    tx.update(ref, detailUpdate); // pending 유지 + 검증 상세 기록
                    return { approved: false as const };
                }

                // 중복 고유번호 재확인 — 트랜잭션 내 쿼리로 동시 신청 경합까지 직렬화한다.
                if (ocr.uniqueNumber) {
                    const dupSnap = await tx.get(
                        db.collection("organizations")
                            .where("uniqueNumber", "==", ocr.uniqueNumber)
                            .where("status", "in", ["pending", "approved"]),
                    );
                    if (dupSnap.docs.some((d) => d.id !== orgId)) {
                        tx.update(ref, detailUpdate); // 중복이면 승인 보류, pending 유지
                        return { approved: false as const, duplicate: true };
                    }
                }

                // CSPRNG + 트랜잭션 안 중복 확인 (utils/inviteCode.ts — Math.random 은 예측 가능해 쓰지 않는다)
                const inviteCode = await allocateInviteCode(tx, db.collection("organizations"), orgId);
                tx.update(ref, {
                    ...detailUpdate,
                    status: "approved",
                    approvedAt: FieldValue.serverTimestamp(),
                    ...inviteCodeFields(inviteCode),
                });
                return { approved: true as const, inviteCode };
            });

            if (outcome.approved) {
                console.log(`[AutoApprove] 자동 승인 확정: ${orgName} (${orgId}), 초대코드: ${outcome.inviteCode}`);
                // 비멱등 발송(알림톡/이메일)은 승인을 실제로 성사시킨 이 실행에서만 1회 수행.
                await sendApprovalSideEffects(orgId, after, outcome.inviteCode, "AutoApprove");
            } else {
                console.log(
                    `[AutoApprove] 자동 승인 미충족/보류 → pending 유지: ${orgName} (${orgId}) ` +
                    `nameMatch=${ocr.nameMatch}, uniqueNumber=${!!ocr.uniqueNumber}, nonProfit=${nonProfit}` +
                    ("duplicate" in outcome && outcome.duplicate ? ", duplicate=true" : ""),
                );
            }
        } catch (err) {
            // OCR/발송 실패는 신청을 막지 않는다 — pending 유지, superAdmin 수동 검토로 진행.
            captureError(err as Error, { context: "autoApproveOrgApplication", orgId });
            console.error(`[AutoApprove] 처리 실패 → pending 유지: ${orgId}: ${(err as Error).message}`);
        }
    },
);
