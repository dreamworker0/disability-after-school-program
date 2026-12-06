/**
 * sendApprovalSideEffects — 기관 승인 확정 후 부수효과 (관리자 상태전환·알림·알림톡/이메일)
 *
 * 승인 자체(status/approvedAt/inviteCode 쓰기 + 멱등성·중복 방지)는 호출자가 **트랜잭션으로
 * 확정**한 뒤, "이 실행이 실제로 승인을 성사시킨 경우에만" 이 함수를 1회 호출해야 한다.
 * 그래야 트리거 재전달(at-least-once)·수동 승인 경합 시에도 비멱등 발송(알림톡)이 중복되지 않는다.
 * (알림톡 재전송 금지 원칙 — sendAlimtalk.ts 참고)
 *
 * 시크릿: 호출하는 배포 함수가 GMAIL_APP_PASSWORD·ALIMTALK_PROXY_TOKEN 을 secrets 로 선언해야
 * 이메일/알림톡 헬퍼(process.env)가 값을 읽는다.
 */
import { getFirestore, FieldValue } from "firebase-admin/firestore";
import { sendApprovalAlimtalk } from "./sendAlimtalk";
import { sendApprovalEmailHelper } from "./sendApprovalEmail";
import { captureError, captureWarning } from "./sentry";

export async function sendApprovalSideEffects(
    orgId: string,
    org: Record<string, unknown>,
    inviteCode: string,
    source = "server",
): Promise<void> {
    const db = getFirestore();
    const orgName = (org.name as string) || "기관";
    const applicantName = (org.applicantName as string) || orgName;
    const applicantEmail = org.applicantEmail as string | undefined;
    const applicantPhone = org.applicantPhone as string | undefined;

    // 1. admin 멤버 상태 전환 + 알림 (users 격리 필드는 organizationId).
    //    익명 신청 단계에는 admin 이 없어 no-op — 신청자는 이후 초대코드로 등록.
    //    실패해도 승인 자체는 되돌리지 않는다.
    try {
        const adminSnap = await db.collection("users")
            .where("organizationId", "==", orgId)
            .where("role", "==", "admin")
            .get();

        for (const adminDoc of adminSnap.docs) {
            await adminDoc.ref.update({ organizationStatus: "approved" });
            await db.collection("notifications").add({
                targetUid: adminDoc.id,
                type: "approval",
                title: "기관 승인 완료",
                message: `${orgName} 기관이 승인되었습니다. 초대 코드: ${inviteCode}`,
                organizationId: orgId,
                read: false,
                createdAt: FieldValue.serverTimestamp(),
            });
        }
    } catch (err) {
        captureError(err as Error, { context: "sendApprovalSideEffects:notifyAdmins", orgId });
        console.error(`[${source}] admin 상태 전환/알림 실패 (승인은 유지): ${(err as Error).message}`);
    }

    // 2. 승인 알림톡 → 실패 시 이메일 폴백 (sendManualApprovalAlimtalk 과 동일 패턴)
    let alimtalkSucceeded = false;
    if (applicantPhone) {
        try {
            const result = await sendApprovalAlimtalk(applicantPhone, applicantName, orgName, inviteCode);
            alimtalkSucceeded = result.success;
            if (!result.success) {
                captureWarning("Auto-approval alimtalk failed - triggering email fallback", {
                    orgId, centerName: orgName,
                    alimtalkErrorCode: result.code, alimtalkErrorMessage: result.message,
                });
            }
        } catch (err) {
            console.error(`[${source}] 알림톡 발송 예외 (이메일 폴백 시도): ${(err as Error).message}`);
        }
    }

    // 3. 알림톡을 못 보냈으면(대상 없음/실패) 이메일로 승인 안내
    if (!alimtalkSucceeded && applicantEmail) {
        try {
            const emailResult = await sendApprovalEmailHelper(applicantEmail, orgName, inviteCode, applicantName);
            if (!emailResult.success) {
                captureError(new Error("Auto-approval: alimtalk and email both failed"), {
                    orgId, centerName: orgName, emailErrorMessage: emailResult.message,
                });
            }
        } catch (err) {
            console.error(`[${source}] 승인 이메일 발송 실패: ${(err as Error).message}`);
        }
    } else if (!alimtalkSucceeded && !applicantEmail) {
        console.warn(`[${source}] 승인 안내 발송 불가 — 전화번호/이메일 모두 없음: ${orgName} (${orgId})`);
    }
}
