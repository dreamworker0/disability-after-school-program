import { onDocumentWritten } from "firebase-functions/v2/firestore";
import { sendDiscordAlert } from "../utils/discord";
import { maskEmail, maskName } from "../utils/maskPii";

export const notifyRoleChange = onDocumentWritten(
    "users/{uid}",
    async (event) => {
        const before = event.data?.before.data();
        const after = event.data?.after.data();
        
        if (!after) return; // 데이터가 완전히 삭제된 경우 무시
        
        const oldRole = before?.role || "user";
        const newRole = after.role || "user";

        // 기존 권한이 superAdmin이 아니었는데, superAdmin으로 변경된 경우 (보안 알림)
        if (oldRole !== "superAdmin" && newRole === "superAdmin") {
            // Discord 는 국외(미국) 채널이고 메시지가 무기한 남으므로 이름·이메일은 마스킹한다.
            // 계정 특정에 필요한 uid/orgId 는 그대로 보내 알림의 조치 가능성을 유지한다.
            const userName = after.name ? maskName(after.name as string) : "이름 없음";
            const email = after.email ? maskEmail(after.email as string) : "이메일 없음";
            const orgId = after.organizationId || "기관 없음";
            const uid = event.params.uid;

            await sendDiscordAlert({
                title: `🚨 치명적 권한 변경 경고`,
                description: `사용자 **${userName}** 에게 시스템 전체 접근 권한(\`superAdmin\`)이 부여되었습니다.\n이 변경이 의도된 권한 부여인지 즉시 확인하세요.`,
                color: 16711680, // Error Red (16진수 FF0000)
                fields: [
                    { name: "사용자명", value: userName, inline: true },
                    { name: "이메일", value: email, inline: true },
                    { name: "계정 UID", value: uid, inline: false },
                    { name: "추정 소속(Org ID)", value: orgId, inline: false }
                ]
            }).catch(e => console.error("Discord alert error:", e));
        }
    }
);
