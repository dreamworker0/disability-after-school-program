import * as logger from "firebase-functions/logger";

const DISCORD_WEBHOOK_URL = process.env.DISCORD_WEBHOOK_URL || "";

/**
 * 사용자가 쓴 글을 Discord 메시지에 넣기 전에 마크다운·멘션 문자를 무력화한다.
 * 기관 신청자·건의 작성자가 `[신청 관리로 이동](https://가짜주소)` 같은 글을 쓰면 운영 채널에
 * 진짜 관리자 링크 옆에 위장 링크가 보였다(2026-12 보안 점검). 링크 문법 `[]`, 강조 `*_~`,
 * 코드 `` ` ``, 인용 `>`, 스포일러 `|`, 제목 `#` 앞에 역슬래시를 붙인다(Discord 화면에는 원래 글자로
 * 보인다). 멘션은 sendDiscordAlert 의 allowed_mentions 로 막는다.
 */
export function escapeDiscordMarkdown(text: string): string {
    return String(text ?? "").replace(/([\\`*_~|>[\]#])/g, "\\$1");
}

export interface DiscordAlertOptions {
    title: string;
    description: string;
    color?: number; // 디스코드 색상 코드 (기본: 빨간색)
    fields?: { name: string; value: string; inline?: boolean }[];
}

/**
 * Discord Webhook으로 알림 메시지(Embed 형태)를 전송합니다.
 * 환경 변수 DISCORD_WEBHOOK_URL이 설정되어 있어야 동작합니다.
 * @param options 알림 제목, 내용, 색상 및 필드
 */
export async function sendDiscordAlert({
    title,
    description,
    color = 16711680, // Error Red (16진수 FF0000)
    fields = [],
}: DiscordAlertOptions): Promise<void> {
    if (!DISCORD_WEBHOOK_URL) {
        // 웹훅 URL이 설정되지 않은 로컬/테스트 환경에서는 조용히 넘어갑니다.
        return;
    }

    try {
        const response = await fetch(DISCORD_WEBHOOK_URL, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
            },
            body: JSON.stringify({
                // 어떤 경우에도 @everyone·역할·사용자 멘션이 울리지 않게 한다
                allowed_mentions: { parse: [] },
                embeds: [
                    {
                        title,
                        description: description.substring(0, 4000), // Discord 본문 길이 제한 방어
                        color,
                        timestamp: new Date().toISOString(),
                        fields,
                    },
                ],
            }),
        });

        if (!response.ok) {
            logger.warn(`[Discord Webhook] Failed with status: ${response.status}`);
        }
    } catch (e) {
        logger.error("[Discord Webhook] Request error", e);
    }
}
