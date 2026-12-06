import { useCallback, useState } from 'react';
import { getDoc } from 'firebase/firestore';
import type {
    MonthlyStatsData,
    ServiceStats,
} from '../../components/superAdmin/dashboard/dashboardUtils';
import {
    CachedDashboardOrgRankingsSchema,
    CachedDashboardStatsSchema,
    CachedDashboardTimeSeriesSchema,
} from '../../schemas/dashboardCache';
import type { OrgStat } from './types';

type FirestoreSnapshot = Awaited<ReturnType<typeof getDoc>>;

export function useDashboardCacheState() {
    const [stats, setStats] = useState<ServiceStats | null>(null);
    const [monthlyStats, setMonthlyStats] =
        useState<MonthlyStatsData | null>(null);
    const [topOrgs, setTopOrgs] = useState<OrgStat[]>([]);
    const [dailyRecordStats, setDailyRecordStats] = useState<
        { date: string; count: number }[]
    >([]);
    const [dailyActiveUserStats, setDailyActiveUserStats] = useState<
        { date: string; users: number }[]
    >([]);
    const [dailyActiveOrgStats, setDailyActiveOrgStats] = useState<{
        date: string;
        active: number;
        inactive: number;
        rejected: number;
        deleted: number;
        dayActive: number;
        dayInactive: number;
        dayRejected: number;
        dayDeleted: number;
    }[]>([]);
    const [hourlyStats, setHourlyStats] = useState<
        { hour: string; count: number }[]
    >([]);
    const [weeklyActiveRate, setWeeklyActiveRate] = useState({
        active: 0,
        total: 0,
    });
    const [monthlyGrowth, setMonthlyGrowth] = useState<
        { month: string; cumulative: number }[]
    >([]);
    const [heatmapData, setHeatmapData] = useState<{
        grid: number[][];
        maxCount: number;
    }>({
        grid: Array.from({ length: 7 }, () => Array(24).fill(0) as number[]),
        maxCount: 1,
    });
    const [dailyAvgDuration, setDailyAvgDuration] = useState<
        { date: string; avg: number }[]
    >([]);
    const [hourlyAvgDuration, setHourlyAvgDuration] = useState<
        { hour: string; avg: number }[]
    >([]);
    const [orgAvgDuration, setOrgAvgDuration] = useState<
        { name: string; avg: number }[]
    >([]);
    const [firstEmployeeStats, setFirstEmployeeStats] = useState<{
        avg: number;
        median: number;
        sameDayRate: number;
        total: number;
    } | null>(null);
    const [firstEmployeeDist, setFirstEmployeeDist] = useState<
        { label: string; count: number; color: string }[]
    >([]);
    const [firstEmployeeTrend, setFirstEmployeeTrend] = useState<
        { month: string; avg: number }[]
    >([]);
    const [orgSizeDistribution, setOrgSizeDistribution] = useState<
        { label: string; count: number; color: string }[]
    >([]);
    const [onboardingStats, setOnboardingStats] = useState({
        total: 0,
        completed: 0,
        rate: 0,
    });
    const [funnelData, setFunnelData] = useState<{
        label: string;
        value: number;
        icon: string;
        color: string;
        gradient: string;
        rate: number;
        dropoff: number;
        conversionFromPrev: number;
    }[]>([]);
    const [lastCacheUpdated, setLastCacheUpdated] = useState<string | null>(
        null,
    );

    const applyCacheDocuments = useCallback((
        statsSnap: FirestoreSnapshot,
        timeSeriesSnap: FirestoreSnapshot,
        orgRankingsSnap: FirestoreSnapshot | null,
    ) => {
        if (statsSnap.exists()) {
            const parsed = CachedDashboardStatsSchema.safeParse(
                statsSnap.data(),
            );
            if (!parsed.success) {
                console.warn(
                    '[dashboardCache] dashboardStats 파싱 실패 — 건너뜀',
                    parsed.error,
                );
            } else {
                const data = parsed.data;
                setStats({
                    approvedOrgs: data.approvedOrgs,
                    withdrawnOrgs: data.withdrawnOrgs,
                    totalUsers: data.totalUsers,
                    adminCount: data.adminCount,
                    employeeCount: data.employeeCount,
                    totalRecords: data.totalRecords,
                    totalActivityMinutes: data.totalActivityMinutes,
                    pendingApps: data.pendingApps,
                    themeStats: data.themeStats,
                    welcomeStats: data.welcomeStats,
                });
                setMonthlyStats(data.monthlyStats);
                setWeeklyActiveRate(data.weeklyActiveRate);
                setMonthlyGrowth(data.monthlyGrowth);
                setFirstEmployeeStats(data.firstEmployeeStats);
                setFirstEmployeeDist(data.firstEmployeeDist);
                setFirstEmployeeTrend(data.firstEmployeeTrend);
                setOnboardingStats(data.onboardingStats);
                setOrgSizeDistribution(data.orgSizeDistribution);
                setLastCacheUpdated(data.lastUpdatedAt);
            }
        }

        if (timeSeriesSnap.exists()) {
            const parsed = CachedDashboardTimeSeriesSchema.safeParse(
                timeSeriesSnap.data(),
            );
            if (!parsed.success) {
                console.warn(
                    '[dashboardCache] dashboardTimeSeries 파싱 실패 — 건너뜀',
                    parsed.error,
                );
            } else {
                const data = parsed.data;
                setDailyRecordStats(data.dailyRecordStats);
                setDailyActiveUserStats(data.dailyActiveUserStats);
                setDailyActiveOrgStats(data.dailyActiveOrgStats);
                setHourlyStats(data.hourlyStats);
                setDailyAvgDuration(data.dailyAvgDuration);
                setHourlyAvgDuration(data.hourlyAvgDuration);

                const grid = Array.from(
                    { length: 7 },
                    () => Array(24).fill(0) as number[],
                );
                data.heatmapData.items.forEach(({ dayIdx, hour, count }) => {
                    if (
                        Number.isInteger(dayIdx)
                        && dayIdx >= 0
                        && dayIdx < 7
                        && Number.isInteger(hour)
                        && hour >= 0
                        && hour < 24
                    ) {
                        grid[dayIdx][hour] = count;
                    }
                });
                setHeatmapData({
                    grid,
                    maxCount: data.heatmapData.maxCount,
                });
            }
        }

        if (orgRankingsSnap?.exists()) {
            const parsed = CachedDashboardOrgRankingsSchema.safeParse(
                orgRankingsSnap.data(),
            );
            if (!parsed.success) {
                console.warn(
                    '[dashboardCache] dashboardOrgRankings 파싱 실패 — 건너뜀',
                    parsed.error,
                );
            } else {
                const data = parsed.data;
                setTopOrgs(data.topOrgs.map((org) => ({
                    ...org,
                    lastRecordDate: org.lastRecordDate
                        ? new Date(org.lastRecordDate)
                        : null,
                })));
                setOrgAvgDuration(data.orgAvgDuration);
                setFunnelData(data.funnelData);
            }
        }
    }, []);

    return {
        stats,
        monthlyStats,
        topOrgs,
        dailyRecordStats,
        dailyActiveUserStats,
        dailyActiveOrgStats,
        hourlyStats,
        weeklyActiveRate,
        monthlyGrowth,
        heatmapData,
        dailyAvgDuration,
        hourlyAvgDuration,
        orgAvgDuration,
        firstEmployeeStats,
        firstEmployeeDist,
        firstEmployeeTrend,
        orgSizeDistribution,
        onboardingStats,
        funnelData,
        lastCacheUpdated,
        applyCacheDocuments,
    };
}
