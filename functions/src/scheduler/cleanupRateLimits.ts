/**
 * cleanupRateLimits — 매일 KST 새벽 4시 30분에 만료된 `_rateLimits` 문서를 정리한다.
 *
 * 원래는 GCP 콘솔의 TTL 정책(`expiresAt`)에 맡기려 했으나, 그 설정은 레포에 남지 않아
 * 켜져 있는지 코드로 확인할 수 없다. 그 사이 `cleanupExpiredRateLimits` 는 어디에서도
 * 호출되지 않아 컬렉션이 무한히 커질 수 있는 상태였다. TTL 이 이미 켜져 있다면 이 작업은
 * 읽기 1회로 끝나므로(지울 문서 없음) 중복이어도 비용 부담이 없다.
 *
 * 스케줄: timeZone 이 Asia/Seoul 이므로 cron 도 KST 기준이다. 예전 "30 19 * * *" 는 UTC 로 착각한
 * 값이라 실제로는 매일 19:30 KST 에 돌았다. 일요일 autoPurgeOrgs(04:00)와 증빙 사본 정리(04:45) 사이에 둔다.
 */
import { onSchedule } from "firebase-functions/v2/scheduler";
import { cleanupExpiredRateLimits } from "../utils/rateLimit";

export const cleanupRateLimits = onSchedule(
    {
        schedule: "30 4 * * *", // 매일 04:30 KST (timeZone 이 Asia/Seoul 이므로 KST 기준)
        timeZone: "Asia/Seoul",
        retryCount: 0,
    },
    async function () {
        try {
            const deleted = await cleanupExpiredRateLimits();
            console.log(`[cleanupRateLimits] 만료 문서 ${deleted}건 삭제`);
        } catch (err: unknown) {
            console.error("[cleanupRateLimits] 정리 실패:", (err as Error).message);
        }
    }
);
