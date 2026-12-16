/**
 * sendAdminNotice — 기관 소속 사용자가 전체에게 공지사항 전송
 */
import { onCall, HttpsError } from "firebase-functions/v2/https";
import { getFirestore } from "firebase-admin/firestore";
import { sendPushToOrg, createInAppNotificationForOrg } from "./sendNotification";
import { checkRateLimitByUid } from "./rateLimit";
import { assertCallerActive } from "./callerGuard";

/** 공지 화면(AdminNotice.tsx)의 maxLength 와 같다 */
const MAX_TITLE_LENGTH = 100;
const MAX_MESSAGE_LENGTH = 500;

/**
 * 알림에 붙이는 보낸 사람 역할. 이름은 본인이 바꿀 수 있어 '원장'처럼 쓸 수 있으므로
 * 서버가 아는 역할을 함께 보여 준다(2026-12 보안 점검).
 */
const ROLE_LABELS: Record<string, string> = {
    superAdmin: "운영자",
    admin: "관리자",
    employee: "직원",
};

const db = getFirestore();

export const sendAdminNotice = onCall(
    { region: "asia-northeast3", enforceAppCheck: true },
    async (request) => {
        if (!request.auth) {
            throw new HttpsError("unauthenticated", "로그인이 필요합니다.");
        }

        const uid = request.auth.uid;

        // Rate Limiting: 사용자당 시간당 20회 (스팸 방지)
        await checkRateLimitByUid("sendAdminNotice", uid, 20, 3600);

        const { orgId } = request.data ?? {};
        const title = typeof request.data?.title === "string" ? request.data.title.trim() : "";
        const message = typeof request.data?.message === "string" ? request.data.message.trim() : "";

        if (typeof orgId !== "string" || !orgId || !title || !message) {
            throw new HttpsError("invalid-argument", "orgId, title, message는 필수입니다.");
        }
        if (title.length > MAX_TITLE_LENGTH || message.length > MAX_MESSAGE_LENGTH) {
            throw new HttpsError(
                "invalid-argument",
                `제목은 ${MAX_TITLE_LENGTH}자, 내용은 ${MAX_MESSAGE_LENGTH}자까지 쓸 수 있습니다.`
            );
        }

        const userDoc = await db.collection("users").doc(uid).get();
        if (!userDoc.exists) {
            throw new HttpsError("permission-denied", "사용자를 찾을 수 없습니다.");
        }

        const userData = userDoc.data()!;
        if (!["superAdmin", "admin", "employee"].includes(userData.role as string)) {
            throw new HttpsError("permission-denied", "기관 소속 사용자만 공지를 보낼 수 있습니다.");
        }

        if (userData.organizationId !== orgId) {
            throw new HttpsError("permission-denied", "자기 기관에만 공지를 보낼 수 있습니다.");
        }

        // 비활성화·퇴사 처리된 사용자가 남은 토큰으로 전 직원에게 공지를 보내지 못하게 한다
        await assertCallerActive(request.auth, userData);

        try {
            const name = (userData.name as string) || (userData.email as string) || "이름 없음";
            const senderName = `${name}(${ROLE_LABELS[userData.role as string] ?? "직원"})`;

            await createInAppNotificationForOrg(
                orgId,
                "admin_notice",
                title,
                `${senderName}: ${message}`,
                null
            );

            await sendPushToOrg(
                orgId,
                {
                    title: `공지: ${title}`,
                    body: message,
                },
                uid
            );

            console.log(`Admin notice sent: org=${orgId}, title="${title}", by=${senderName}`);
            return { success: true };
        } catch (err: unknown) {
            console.error("Admin notice failed:", (err as Error).message);
            throw new HttpsError("internal", "공지 전송에 실패했습니다.");
        }
    }
);
