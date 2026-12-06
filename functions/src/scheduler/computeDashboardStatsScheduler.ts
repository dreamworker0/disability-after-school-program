/**
 * computeDashboardStats — 대시보드 통계 배치 계산 스케줄러
 * 실제 로직은 caching/computeDashboardStats.ts의 computeAllDashboardStats()에 위임.
 *
 * 주기 주의: 매 실행이 organizations/users/beneficiaries 와 **activityRecords 전체 기간**을
 * 조회한다(실행당 수만 read — 30일치가 아니다. 전체/기관 활동시간과 전월 대비가 전 기간
 * 집계를 요구한다). 매시간 돌리면 이 스케줄러만으로 Firestore 무료 읽기 한도(5만/일)를
 * 초과하므로 6시간 주기로 유지한다.
 * 즉시 반영이 필요하면 superAdmin 이 refreshDashboardStats onCall 로 수동 갱신한다.
 *
 * 실패해도 캐시 문서는 직전 값 그대로 남는다 — 화면은 멀쩡해 보이므로 조용히 낡는다.
 * 그래서 실패는 Discord 로 알리고, 화면에도 `lastUpdatedAt` 을 노출한다
 * (`ServiceDashboard.tsx`). 전 기간 스캔 자체를 없애는 사전집계는 ADR-0010 참고.
 */
import { onSchedule } from "firebase-functions/v2/scheduler";
import { computeAllDashboardStats } from "../caching/computeDashboardStats";
import { sendDiscordAlert } from "../utils/discord";

export const computeDashboardStats = onSchedule(
    {
        schedule: "every 6 hours",
        timeZone: "Asia/Seoul",
        retryCount: 1,
        memory: "512MiB",
        timeoutSeconds: 300,
    },
    async function () {
        try {
            await computeAllDashboardStats();
        } catch (err: unknown) {
            const message = (err as Error).message;
            console.error("[computeDashboardStats] 통계 갱신 실패:", message);
            await sendDiscordAlert({
                title: "⚠️ 대시보드 통계 갱신 실패",
                description:
                    "슈퍼관리자 대시보드가 직전 값으로 고정됩니다(화면상으로는 정상으로 보임). "
                    + "메모리(512MiB)·타임아웃(300s) 초과라면 전 기간 스캔이 한계에 닿았다는 신호입니다.",
                color: 16766720,
                fields: [{ name: "오류", value: message.slice(0, 1000), inline: false }],
            }).catch((alertErr) =>
                console.error("[computeDashboardStats] Discord 알림 실패:", (alertErr as Error).message)
            );
            throw err; // 재시도(retryCount: 1)와 Cloud Scheduler 실패 표시를 유지한다
        }
    }
);
