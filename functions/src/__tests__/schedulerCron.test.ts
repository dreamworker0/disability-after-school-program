/**
 * 스케줄 함수 cron 시각 회귀 테스트.
 *
 * `timeZone: "Asia/Seoul"` 을 주면 cron 식도 KST 로 해석된다. 예전 코드는 cron 을 UTC 로 착각해
 * "0 19 * * *" // UTC 19:00 = KST 04:00 처럼 적었고, 그 결과 새벽 정리 작업들이 실제로는
 * 15시간 어긋난 저녁 시간대(19:00 KST 등)에 돌았다. 여기서는 배포 매니페스트(`__endpoint`)에
 * 실리는 값을 그대로 확인해 OPERATIONS.md §4.1 의 KST 시각과 맞는지, 서로 같은 분에 겹치지 않는지 고정한다.
 */
jest.mock("../utils/discord", () => ({ sendDiscordAlert: jest.fn() }));
jest.mock("../utils/beneficiaryReferences", () => ({ BENEFICIARY_REFERENCES: [] }));

import { auditOrphanReferences } from "../scheduler/auditOrphanReferences";
import { cleanupCertificateImages } from "../scheduler/cleanupCertificateImages";
import { cleanupRateLimits } from "../scheduler/cleanupRateLimits";

interface ScheduleTrigger {
    schedule: unknown;
    timeZone?: unknown;
}

function triggerOf(fn: unknown): ScheduleTrigger {
    return (fn as { __endpoint: { scheduleTrigger: ScheduleTrigger } }).__endpoint.scheduleTrigger;
}

const MINUTES_PER_DAY = 24 * 60;

/** "m h * * dow" 형태의 cron 을 한 주 안의 분 단위 슬롯(일요일 00:00 = 0)으로 펼친다. */
function weeklySlots(cron: string): number[] {
    const [m, h, dom, mon, dow] = cron.trim().split(/\s+/);
    if (dom !== "*" || mon !== "*" || !/^\d+$/.test(m) || !/^\d+$/.test(h)) {
        throw new Error(`이 테스트가 해석하지 못하는 cron: ${cron}`);
    }
    const days = dow === "*" ? [0, 1, 2, 3, 4, 5, 6] : [Number(dow)];
    return days.map((d) => d * MINUTES_PER_DAY + Number(h) * 60 + Number(m));
}

/** 이 테스트가 직접 import 하지 않는 스케줄 — OPERATIONS.md §4.1 의 KST 시각 */
const OTHER_SCHEDULES: Record<string, string> = {
    backupFirestore: "0 3 * * 0", // 매주 일요일 03:00
    autoPurgeOrgs: "0 4 * * 0", // 매주 일요일 04:00
    syncHolidaysScheduled: "0 6 * * 1", // 매주 월요일 06:00
};

const CASES: Array<[string, unknown, string]> = [
    ["cleanupRateLimits", cleanupRateLimits, "30 4 * * *"], // 매일 04:30
    ["cleanupCertificateImages", cleanupCertificateImages, "45 4 * * *"], // 매일 04:45
    ["auditOrphanReferences", auditOrphanReferences, "0 5 * * 2"], // 매주 화요일 05:00
];

describe("스케줄 함수 cron (KST)", () => {
    it.each(CASES)("%s 는 Asia/Seoul 기준 의도한 KST 시각에 등록된다", (_name, fn, expected) => {
        const trigger = triggerOf(fn);
        expect(trigger.timeZone).toBe("Asia/Seoul");
        expect(trigger.schedule).toBe(expected);
    });

    it("새벽 정리 작업은 KST 새벽(00:00~06:59)에 돈다 — UTC 착각으로 낮·저녁에 돌지 않는다", () => {
        for (const [, fn] of CASES) {
            for (const slot of weeklySlots(String(triggerOf(fn).schedule))) {
                const hour = Math.floor((slot % MINUTES_PER_DAY) / 60);
                expect(hour).toBeLessThan(7);
            }
        }
    });

    it("어떤 두 스케줄도 같은 분에 겹치지 않는다 (일요일 백업 03:00·purge 04:00 포함)", () => {
        const all: Array<[string, string]> = [
            ...CASES.map(([name, fn]): [string, string] => [name, String(triggerOf(fn).schedule)]),
            ...Object.entries(OTHER_SCHEDULES),
        ];
        const owner = new Map<number, string>();
        const collisions: string[] = [];
        for (const [name, cron] of all) {
            for (const slot of weeklySlots(cron)) {
                const prev = owner.get(slot);
                if (prev) collisions.push(`${prev} ↔ ${name}`);
                owner.set(slot, name);
            }
        }
        expect(collisions).toEqual([]);
    });
});
