import { describe, expect, it } from 'vitest';
import { CachedDashboardStatsSchema } from '../../schemas/dashboardCache';

describe('CachedDashboardStatsSchema cache v2', () => {
    it('활동기록 수와 활동시간 필드를 파싱하고 차량 필드를 제거한다', () => {
        const parsed = CachedDashboardStatsSchema.parse({
            schemaVersion: 2,
            approvedOrgs: 1,
            totalUsers: 2,
            adminCount: 1,
            employeeCount: 1,
            totalRecords: 3,
            totalActivityMinutes: 210,
            pendingApps: 0,
            monthlyStats: {
                monthLabel: '2026년 7월',
                records: 3,
                activityMinutes: 210,
                activeUsers: 1,
                prevRecords: 2,
                prevActivityMinutes: 120,
                prevActiveUsers: 1,
            },
            lastUpdatedAt: '2026-07-30T00:00:00.000Z',
            computeDurationMs: 10,
        });

        expect(parsed.schemaVersion).toBe(2);
        expect(parsed.totalRecords).toBe(3);
        expect(parsed.totalActivityMinutes).toBe(210);
        expect(parsed).not.toHaveProperty('totalDistance');
    });

    it('빈 캐시와 버전 1 캐시를 활동시간 0인 버전 2로 안전하게 폴백한다', () => {
        const empty = CachedDashboardStatsSchema.parse({});
        const legacy = CachedDashboardStatsSchema.parse({
            schemaVersion: 1,
            totalLogs: 9,
            totalDistance: 360,
            monthlyStats: {
                logs: 4,
                distance: 180,
            },
        });

        expect(empty).toMatchObject({
            schemaVersion: 2,
            totalRecords: 0,
            totalActivityMinutes: 0,
        });
        expect(legacy).toMatchObject({
            schemaVersion: 2,
            totalRecords: 0,
            totalActivityMinutes: 0,
            monthlyStats: {
                records: 0,
                activityMinutes: 0,
            },
        });
    });
});
