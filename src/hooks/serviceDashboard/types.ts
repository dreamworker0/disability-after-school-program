import type { Dispatch, SetStateAction } from 'react';
import type { z } from 'zod';
import {
    CachedDashboardOrgRankingsSchema,
    CachedDashboardStatsSchema,
    CachedDashboardTimeSeriesSchema,
} from '../../schemas/dashboardCache';

export interface OrgStat {
    id: string;
    name: string;
    address: string;
    lat: number;
    lng: number;
    records: number;
    users: number;
    beneficiaries: number;
    activityMinutes: number;
    lastRecordDate: Date | null;
    totalDuration: number;
    durationCount: number;
    [key: string]: unknown;
}

export type CachedDashboardStats = z.infer<typeof CachedDashboardStatsSchema>;
export type CachedDashboardTimeSeries = z.infer<
    typeof CachedDashboardTimeSeriesSchema
>;
export type CachedDashboardOrgRankings = z.infer<
    typeof CachedDashboardOrgRankingsSchema
>;

export interface NotificationSetters {
    setNotifSummary: Dispatch<SetStateAction<{
        total: number;
        read: number;
        unread: number;
        readRate: number;
    } | null>>;
    setDailyNotifStats: Dispatch<SetStateAction<{
        date: string;
        sent: number;
        read: number;
    }[]>>;
    setNotifTypeStats: Dispatch<SetStateAction<{
        type: string;
        count: number;
        color: string;
    }[]>>;
}
