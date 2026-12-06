import { computeDuration, toDate } from "./utils";

export interface DashboardSourceDocument {
    id: string;
    orgId?: string;
    organizationId?: string;
    name?: string;
    address?: string;
    aiVerifyDetail?: { address?: string };
    lat?: number;
    lng?: number;
    status?: string;
    /** 슈퍼관리자 전용 테스트 기관 표식 — 글로벌 집계에서 제외 대상 */
    isTestOrg?: boolean;
    deletedAt?: unknown;
    createdAt?: unknown;
    approvedAt?: unknown;
    timeToFirstEmployeeDays?: number;
    role?: string;
    theme?: string;
    welcomeDismissed?: boolean;
    createdBy?: string;
    date?: string;
    timestamp?: unknown;
    startTime?: unknown;
    endTime?: unknown;
}

export interface ParsedData {
    orgs: DashboardSourceDocument[];
    users: DashboardSourceDocument[];
    records: DashboardSourceDocument[];
    beneficiaries: DashboardSourceDocument[];
    pendingAppsCount: number;
    totalRecordsCount?: number;
}

interface OrgInfo {
    id: string;
    name: string;
    address: string;
    lat: number;
    lng: number;
    status: string;
    deletedAt: unknown;
    createdAt: Date | null;
    approvedAt: Date | null;
    timeToFirstEmployeeDays: number | null;
}

interface OrgStats {
    id: string;
    name: string;
    address: string;
    lat: number;
    lng: number;
    records: number;
    users: number;
    beneficiaries: number;
    activityMinutes: number;
    lastRecordDate: string | null;
    totalDuration: number;
    durationCount: number;
}

function toLocalDateKey(date: Date): string {
    return [
        date.getFullYear(),
        String(date.getMonth() + 1).padStart(2, "0"),
        String(date.getDate()).padStart(2, "0"),
    ].join("-");
}

export function buildDashboardStats(
    parsed: ParsedData,
    orgFilterId: string | null,
    startTime: number,
) {
    const now = new Date();
    const year = now.getFullYear();
    const month = now.getMonth();
    const thirtyDaysAgo = new Date(year, month, now.getDate() - 29);
    const sevenDaysAgo = new Date(year, month, now.getDate() - 6);
    const prevMonth = month === 0 ? 11 : month - 1;
    const prevYear = month === 0 ? year - 1 : year;

    const approvedOrgMap: Record<string, OrgStats> = {};
    const allOrgList: OrgInfo[] = [];
    const approvalList: { approvedAt: Date; name: string }[] = [];
    const firstEmpDaysList: { days: number; approvedAt: Date }[] = [];

    parsed.orgs.forEach((data) => {
        if (orgFilterId && data.id !== orgFilterId) return;
        const createdAt = toDate(data.createdAt);
        const approvedAt = toDate(data.approvedAt);

        allOrgList.push({
            id: data.id,
            name: data.name || "이름 없음",
            address: data.address || data.aiVerifyDetail?.address || "",
            lat: data.lat || 0,
            lng: data.lng || 0,
            status: data.status || "",
            deletedAt: data.deletedAt || null,
            createdAt,
            approvedAt,
            timeToFirstEmployeeDays: data.timeToFirstEmployeeDays ?? null,
        });

        if (data.deletedAt || data.status !== "approved") return;

        approvedOrgMap[data.id] = {
            id: data.id,
            name: data.name || "이름 없음",
            address: data.address || data.aiVerifyDetail?.address || "",
            lat: data.lat || 0,
            lng: data.lng || 0,
            records: 0,
            users: 0,
            beneficiaries: 0,
            activityMinutes: 0,
            lastRecordDate: null,
            totalDuration: 0,
            durationCount: 0,
        };

        if (approvedAt) {
            approvalList.push({ approvedAt, name: data.name || "이름 없음" });
            if (data.timeToFirstEmployeeDays != null) {
                firstEmpDaysList.push({
                    days: data.timeToFirstEmployeeDays,
                    approvedAt,
                });
            }
        }
    });

    let totalUsers = 0;
    let adminCount = 0;
    let employeeCount = 0;
    let darkCount = 0;
    let lightCount = 0;
    let noneCount = 0;
    let welcomeDismissedCount = 0;
    let welcomeNotDismissedCount = 0;
    const orgHasEmployee = new Set<string>();

    parsed.users.forEach((data) => {
        if (orgFilterId && data.organizationId !== orgFilterId) return;
        if (data.role === "superAdmin") return;

        totalUsers++;
        if (data.role === "admin") adminCount++;
        else if (data.role === "employee") employeeCount++;

        if (data.theme === "dark") darkCount++;
        else if (data.theme === "light") lightCount++;
        else noneCount++;

        if (data.welcomeDismissed === true) welcomeDismissedCount++;
        else welcomeNotDismissedCount++;

        if (data.organizationId) {
            orgHasEmployee.add(data.organizationId);
            if (approvedOrgMap[data.organizationId]) {
                approvedOrgMap[data.organizationId].users++;
            }
        }
    });

    let totalActivityMinutes = 0;
    let monthRecords = 0;
    let monthActivityMinutes = 0;
    let prevRecords = 0;
    let prevActivityMinutes = 0;
    const monthActiveUsers = new Set<string>();
    const prevMonthActiveUsers = new Set<string>();
    const dailyRecordMap: Record<string, number> = {};
    const dailyActiveUserMap: Record<string, Set<string>> = {};
    const dailyDurationMap: Record<string, number[]> = {};
    const hourMap: Record<string, number> = {};
    const hourDurationMap: Record<string, number[]> = {};
    const heatGrid = Array.from({ length: 7 }, () =>
        Array(24).fill(0) as number[],
    );
    const weeklyActiveUsers = new Set<string>();

    for (let i = 0; i < 30; i++) {
        const date = new Date(thirtyDaysAgo);
        date.setDate(date.getDate() + i);
        const key = toLocalDateKey(date);
        dailyRecordMap[key] = 0;
        dailyActiveUserMap[key] = new Set();
        dailyDurationMap[key] = [];
    }
    for (let hour = 0; hour < 24; hour++) {
        const key = `${hour.toString().padStart(2, "0")}시`;
        hourMap[key] = 0;
        hourDurationMap[key] = [];
    }

    parsed.records.forEach((data) => {
        const orgId = data.organizationId || data.orgId;
        if (orgFilterId && orgId !== orgFilterId) return;

        const uid = data.createdBy;
        const recordDate = toDate(data.timestamp || data.createdAt || data.date);
        const duration = computeDuration(data.startTime, data.endTime);
        totalActivityMinutes += duration;

        if (orgId && approvedOrgMap[orgId]) {
            const org = approvedOrgMap[orgId];
            org.records++;
            org.activityMinutes += duration;
            if (recordDate) {
                const isoDate = recordDate.toISOString();
                if (!org.lastRecordDate || isoDate > org.lastRecordDate) {
                    org.lastRecordDate = isoDate;
                }
            }
            if (duration > 0) {
                org.totalDuration += duration;
                org.durationCount++;
            }
        }

        if (!recordDate) return;
        if (recordDate.getFullYear() === year && recordDate.getMonth() === month) {
            monthRecords++;
            monthActivityMinutes += duration;
            if (uid) monthActiveUsers.add(uid);
        } else if (
            recordDate.getFullYear() === prevYear
            && recordDate.getMonth() === prevMonth
        ) {
            prevRecords++;
            prevActivityMinutes += duration;
            if (uid) prevMonthActiveUsers.add(uid);
        }

        if (recordDate < thirtyDaysAgo) return;
        const dateKey = typeof data.date === "string"
            && /^\d{4}-\d{2}-\d{2}$/.test(data.date)
            ? data.date
            : toLocalDateKey(recordDate);
        if (dailyRecordMap[dateKey] !== undefined) dailyRecordMap[dateKey]++;
        if (dailyActiveUserMap[dateKey] && uid) {
            dailyActiveUserMap[dateKey].add(uid);
        }
        if (duration > 0 && dailyDurationMap[dateKey]) {
            dailyDurationMap[dateKey].push(duration);
        }

        if (typeof data.startTime === "string") {
            const hour = Number.parseInt(data.startTime.split(":")[0], 10);
            if (!Number.isNaN(hour) && hour >= 0 && hour < 24) {
                const hourKey = `${hour.toString().padStart(2, "0")}시`;
                hourMap[hourKey]++;
                if (duration > 0) hourDurationMap[hourKey].push(duration);
                heatGrid[recordDate.getDay()][hour]++;
            }
        }

        if (recordDate >= sevenDaysAgo && uid) weeklyActiveUsers.add(uid);
    });

    parsed.beneficiaries.forEach((data) => {
        const orgId = data.organizationId || data.orgId;
        if (orgFilterId && orgId !== orgFilterId) return;
        if (orgId && approvedOrgMap[orgId]) {
            approvedOrgMap[orgId].beneficiaries++;
        }
    });

    const orgListFiltered = allOrgList.filter((org) => org.createdAt);
    let cumulativeActive = 0;
    let cumulativeInactive = 0;
    let cumulativeRejected = 0;
    let cumulativeDeleted = 0;
    orgListFiltered.forEach((org) => {
        if (!org.createdAt || org.createdAt >= thirtyDaysAgo) return;
        if (org.status === "rejected") cumulativeRejected++;
        else if (org.deletedAt) cumulativeDeleted++;
        else if (org.status === "approved" && orgHasEmployee.has(org.id)) {
            cumulativeActive++;
        } else if (org.status === "approved") cumulativeInactive++;
    });

    const dailyOrgData = [];
    for (let i = 0; i < 30; i++) {
        const date = new Date(thirtyDaysAgo);
        date.setDate(date.getDate() + i);
        const dayStart = new Date(
            date.getFullYear(),
            date.getMonth(),
            date.getDate(),
        );
        const dayEnd = new Date(
            date.getFullYear(),
            date.getMonth(),
            date.getDate(),
            23,
            59,
            59,
            999,
        );
        let dayActive = 0;
        let dayInactive = 0;
        let dayRejected = 0;
        let dayDeleted = 0;

        orgListFiltered
            .filter((org) =>
                org.createdAt
                && org.createdAt >= dayStart
                && org.createdAt <= dayEnd,
            )
            .forEach((org) => {
                if (org.status === "rejected") {
                    cumulativeRejected++;
                    dayRejected++;
                } else if (org.deletedAt) {
                    cumulativeDeleted++;
                    dayDeleted++;
                } else if (
                    org.status === "approved"
                    && orgHasEmployee.has(org.id)
                ) {
                    cumulativeActive++;
                    dayActive++;
                } else if (org.status === "approved") {
                    cumulativeInactive++;
                    dayInactive++;
                }
            });

        dailyOrgData.push({
            date: toLocalDateKey(date),
            active: cumulativeActive,
            inactive: cumulativeInactive,
            rejected: cumulativeRejected,
            deleted: cumulativeDeleted,
            dayActive,
            dayInactive,
            dayRejected,
            dayDeleted,
        });
    }

    const monthGrowthMap: Record<string, number> = {};
    approvalList
        .sort((a, b) => a.approvedAt.getTime() - b.approvedAt.getTime())
        .forEach(({ approvedAt }) => {
            const key = `${approvedAt.getFullYear()}.${String(
                approvedAt.getMonth() + 1,
            ).padStart(2, "0")}`;
            monthGrowthMap[key] = (monthGrowthMap[key] || 0) + 1;
        });
    let cumulativeGrowth = 0;
    const monthlyGrowth = Object.keys(monthGrowthMap).sort().map((key) => {
        cumulativeGrowth += monthGrowthMap[key];
        return { month: key, cumulative: cumulativeGrowth };
    });

    let firstEmployeeStats = null;
    let firstEmployeeDist: { label: string; count: number; color: string }[] = [];
    let firstEmployeeTrend: { month: string; avg: number }[] = [];
    if (firstEmpDaysList.length > 0) {
        const dayValues = firstEmpDaysList.map(({ days }) => days)
            .sort((a, b) => a - b);
        const total = dayValues.length;
        const average = Math.round(
            dayValues.reduce((sum, value) => sum + value, 0) / total * 10,
        ) / 10;
        const median = total % 2 === 0
            ? (dayValues[total / 2 - 1] + dayValues[total / 2]) / 2
            : dayValues[Math.floor(total / 2)];
        const sameDayCount = dayValues.filter((days) => days === 0).length;
        firstEmployeeStats = {
            avg: average,
            median,
            sameDayRate: Math.round((sameDayCount / total) * 100),
            total,
        };
        const buckets = [
            { label: "당일", min: 0, max: 0, color: "#22c55e" },
            { label: "1일", min: 1, max: 1, color: "#3b82f6" },
            { label: "2~3일", min: 2, max: 3, color: "#6366f1" },
            { label: "4~7일", min: 4, max: 7, color: "#8b5cf6" },
            { label: "8~14일", min: 8, max: 14, color: "#f59e0b" },
            { label: "15~30일", min: 15, max: 30, color: "#f97316" },
            { label: "30일+", min: 31, max: Infinity, color: "#ef4444" },
        ];
        firstEmployeeDist = buckets.map((bucket) => ({
            label: bucket.label,
            count: dayValues.filter(
                (days) => days >= bucket.min && days <= bucket.max,
            ).length,
            color: bucket.color,
        }));

        const monthAverageMap: Record<string, number[]> = {};
        firstEmpDaysList.forEach(({ days, approvedAt }) => {
            const key = `${approvedAt.getFullYear()}.${String(
                approvedAt.getMonth() + 1,
            ).padStart(2, "0")}`;
            monthAverageMap[key] ||= [];
            monthAverageMap[key].push(days);
        });
        firstEmployeeTrend = Object.keys(monthAverageMap).sort().map((key) => ({
            month: key,
            avg: Math.round(
                monthAverageMap[key].reduce((sum, value) => sum + value, 0)
                / monthAverageMap[key].length * 10,
            ) / 10,
        }));
    }

    const topOrgs = Object.values(approvedOrgMap);
    const orgAvgDuration = topOrgs
        .filter((org) => org.durationCount >= 10)
        .map((org) => ({
            name: org.name,
            avg: Math.round(org.totalDuration / org.durationCount),
        }))
        .sort((a, b) => b.avg - a.avg)
        .slice(0, 15);
    const totalOrgsCount = topOrgs.length;
    const funnelSteps = totalOrgsCount > 0
        ? [
            { label: "신청 기관", value: totalOrgsCount, icon: "📋", color: "#3b82f6", gradient: "from-blue-500 to-blue-600" },
            { label: "활성 기관 (직원 등록)", value: topOrgs.filter((org) => org.users > 0).length, icon: "👥", color: "#8b5cf6", gradient: "from-violet-500 to-violet-600" },
            { label: "수급자 등록", value: topOrgs.filter((org) => org.beneficiaries > 0).length, icon: "🧑‍🤝‍🧑", color: "#f59e0b", gradient: "from-amber-500 to-amber-600" },
            { label: "활동 기록 작성", value: topOrgs.filter((org) => org.records > 0).length, icon: "📝", color: "#22c55e", gradient: "from-emerald-500 to-emerald-600" },
        ]
        : [];
    const funnelData = funnelSteps.map((step, index) => ({
        ...step,
        rate: Math.round((step.value / totalOrgsCount) * 100),
        dropoff: index > 0 ? funnelSteps[index - 1].value - step.value : 0,
        conversionFromPrev: index > 0 && funnelSteps[index - 1].value > 0
            ? Math.round((step.value / funnelSteps[index - 1].value) * 100)
            : 100,
    }));

    let small = 0;
    let medium = 0;
    let large = 0;
    topOrgs.forEach((org) => {
        if (org.users <= 2) small++;
        else if (org.users <= 10) medium++;
        else large++;
    });
    const orgSizeDistribution = [
        { label: "소규모 (1~2명)", count: small, color: "#60a5fa" },
        { label: "중규모 (3~10명)", count: medium, color: "#34d399" },
        { label: "대규모 (11명 이상)", count: large, color: "#f59e0b" },
    ];
    const onboardingCompleted = topOrgs.filter(
        (org) => org.users > 0 && org.beneficiaries > 0 && org.records > 0,
    ).length;
    const dailyRecordStats = Object.entries(dailyRecordMap)
        .map(([date, count]) => ({ date, count }))
        .sort((a, b) => a.date.localeCompare(b.date));
    const dailyActiveUserStats = Object.entries(dailyActiveUserMap)
        .map(([date, users]) => ({ date, users: users.size }))
        .sort((a, b) => a.date.localeCompare(b.date));
    const dailyAvgDuration = Object.entries(dailyDurationMap)
        .map(([date, durations]) => ({
            date,
            avg: durations.length > 0
                ? Math.round(
                    durations.reduce((sum, value) => sum + value, 0)
                    / durations.length,
                )
                : 0,
        }))
        .sort((a, b) => a.date.localeCompare(b.date));
    const hourlyStats = Object.entries(hourMap)
        .map(([hour, count]) => ({ hour, count }));
    const hourlyAvgDuration = Object.entries(hourDurationMap)
        .map(([hour, durations]) => ({
            hour,
            avg: durations.length > 0
                ? Math.round(
                    durations.reduce((sum, value) => sum + value, 0)
                    / durations.length,
                )
                : 0,
        }));
    const heatItems = heatGrid.flatMap((row, dayIdx) =>
        row.map((count, hour) => ({ dayIdx, hour, count }))
            .filter(({ count }) => count > 0),
    );
    const approvedOrgs = allOrgList.filter(
        (org) => org.status === "approved",
    ).length;
    const withdrawnOrgs = allOrgList.filter(
        (org) => org.status === "withdrawn",
    ).length;
    const totalRecords = parsed.totalRecordsCount ?? parsed.records.length;

    return {
        dashboardStats: {
            schemaVersion: 2,
            approvedOrgs,
            withdrawnOrgs,
            totalUsers,
            adminCount,
            employeeCount,
            totalRecords,
            totalActivityMinutes,
            pendingApps: orgFilterId ? 0 : parsed.pendingAppsCount,
            weeklyActiveRate: {
                active: weeklyActiveUsers.size,
                total: totalUsers,
            },
            monthlyGrowth,
            themeStats: {
                dark: darkCount,
                light: lightCount,
                none: noneCount,
            },
            welcomeStats: {
                dismissed: welcomeDismissedCount,
                notDismissed: welcomeNotDismissedCount,
                rate: totalUsers > 0
                    ? Math.round((welcomeDismissedCount / totalUsers) * 100)
                    : 0,
            },
            monthlyStats: {
                monthLabel: `${year}년 ${month + 1}월`,
                records: monthRecords,
                activityMinutes: monthActivityMinutes,
                activeUsers: monthActiveUsers.size,
                prevRecords,
                prevActivityMinutes,
                prevActiveUsers: prevMonthActiveUsers.size,
            },
            firstEmployeeStats,
            firstEmployeeDist,
            firstEmployeeTrend,
            onboardingStats: {
                total: totalOrgsCount,
                completed: onboardingCompleted,
                rate: totalOrgsCount > 0
                    ? Math.round((onboardingCompleted / totalOrgsCount) * 100)
                    : 0,
            },
            orgSizeDistribution,
            lastUpdatedAt: new Date().toISOString(),
            computeDurationMs: Date.now() - startTime,
        },
        dashboardTimeSeries: {
            schemaVersion: 2,
            dailyRecordStats,
            dailyActiveUserStats,
            dailyActiveOrgStats: dailyOrgData,
            dailyAvgDuration,
            hourlyStats,
            hourlyAvgDuration,
            heatmapData: {
                items: heatItems,
                maxCount: Math.max(1, ...heatItems.map(({ count }) => count)),
            },
            lastUpdatedAt: new Date().toISOString(),
        },
        dashboardOrgRankings: {
            schemaVersion: 2,
            topOrgs,
            orgAvgDuration,
            funnelData,
            lastUpdatedAt: new Date().toISOString(),
        },
    };
}
