const writes = new Map<string, Record<string, unknown>>();

const snapshot = (docs: { id: string; data: Record<string, unknown> }[]) => ({
    docs: docs.map(({ id, data }) => ({ id, data: () => data })),
});

const activityRecords = {
    get: jest.fn(),
    where: jest.fn(),
    count: jest.fn(),
    // select(...).get() 체이닝 — 실제 구현은 집계에 쓰는 필드만 받아 온다.
    select: jest.fn(() => activityRecords),
};

/** select 로 어떤 필드를 요청했는지 컬렉션별로 기록한다 */
const selectedFields: Record<string, string[]> = {};

const mockDb = {
    collection: jest.fn((name: string) => {
        if (name === "activityRecords") return activityRecords;
        if (name === "organizations") {
            return {
                get: jest.fn().mockResolvedValue(snapshot([{
                    id: "org-1",
                    data: {
                        name: "테스트 기관",
                        status: "approved",
                        createdAt: "2026-05-01T00:00:00.000Z",
                        approvedAt: "2026-05-01T00:00:00.000Z",
                    },
                }])),
            };
        }
        if (name === "orgApplications") {
            return {
                where: jest.fn().mockReturnValue({
                    count: jest.fn().mockReturnValue({
                        get: jest.fn().mockResolvedValue({
                            data: () => ({ count: 0 }),
                        }),
                    }),
                }),
            };
        }
        const empty = {
            get: jest.fn().mockResolvedValue(snapshot([])),
            select: jest.fn((...fields: string[]) => {
                selectedFields[name] = fields;
                return empty;
            }),
        };
        return empty;
    }),
    doc: jest.fn((path: string) => ({ path })),
    batch: jest.fn(() => ({
        set: (
            ref: { path: string },
            data: Record<string, unknown>,
        ) => writes.set(ref.path, data),
        commit: jest.fn().mockResolvedValue(undefined),
    })),
};

jest.mock("firebase-admin/firestore", () => ({
    getFirestore: () => mockDb,
}));

import { computeAllDashboardStats } from "../caching/computeDashboardStats";

describe("computeAllDashboardStats", () => {
    beforeEach(() => {
        jest.useFakeTimers().setSystemTime(
            new Date("2026-07-30T12:00:00+09:00"),
        );
        writes.clear();
        for (const key of Object.keys(selectedFields)) delete selectedFields[key];
        jest.clearAllMocks();
        activityRecords.select.mockImplementation(() => activityRecords);
        activityRecords.get.mockResolvedValue(snapshot([{
            id: "record-prev-month",
            data: {
                orgId: "org-1",
                createdBy: "employee-1",
                date: "2026-06-01",
                startTime: "09:00",
                endTime: "10:00",
            },
        }]));
        activityRecords.where.mockReturnValue({
            get: jest.fn().mockResolvedValue(snapshot([])),
        });
        activityRecords.count.mockReturnValue({
            get: jest.fn().mockResolvedValue({
                data: () => ({ count: 1 }),
            }),
        });
    });

    afterEach(() => {
        jest.useRealTimers();
    });

    it("30일보다 오래된 전월 기록도 전체·기관 활동시간과 전월 지표에 포함한다", async () => {
        await computeAllDashboardStats();

        expect(writes.get("system/dashboardStats")).toMatchObject({
            totalRecords: 1,
            totalActivityMinutes: 60,
            monthlyStats: {
                prevRecords: 1,
                prevActivityMinutes: 60,
            },
        });
        expect(writes.get("system/dashboardStats_org-1")).toMatchObject({
            totalRecords: 1,
            totalActivityMinutes: 60,
        });
    });

    // 이 함수는 activityRecords 를 전 기간 무필터로 읽는다. 문서에는 지원내용·활동내용 등
    // 긴 텍스트가 들어 있어 통째로 받으면 512MiB·300s 한도에 먼저 부딪히고, 그러면 캐시가
    // 갱신되지 않은 채 대시보드가 조용히 낡는다. select() 로 집계에 쓰는 필드만 받아야 한다.
    it("집계에 쓰는 필드만 select 로 받는다 — builder 가 읽는 필드를 모두 포함한다", async () => {
        await computeAllDashboardStats();

        // dashboard/builder.ts 의 parsed.records 순회가 실제로 읽는 필드들
        expect(activityRecords.select).toHaveBeenCalledWith(
            "orgId",
            "organizationId",
            "createdBy",
            "timestamp",
            "createdAt",
            "date",
            "startTime",
            "endTime",
        );
        // users / beneficiaries 도 마찬가지
        expect(selectedFields.users).toEqual(
            expect.arrayContaining(["organizationId", "role", "theme", "welcomeDismissed"]),
        );
        expect(selectedFields.beneficiaries).toEqual(
            expect.arrayContaining(["orgId", "organizationId"]),
        );
    });
});
