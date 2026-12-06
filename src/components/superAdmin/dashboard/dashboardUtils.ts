/**
 * ServiceDashboard 공통 유틸리티 & 상수
 */

/* ── 상수 ── */
export const ORG_PAGE_SIZE = 10;

/* ── 헬퍼 함수 ── */

export function minutesToHours(minutes: number): string {
    const hours = Math.max(0, minutes) / 60;
    return Number.isInteger(hours) ? hours.toFixed(0) : hours.toFixed(1);
}

export const tooltipStyle = {
    contentStyle: {
        backgroundColor: 'rgba(17, 24, 39, 0.9)',
        border: '1px solid #374151',
        borderRadius: '12px',
        fontSize: '13px',
        color: '#e5e7eb',
    },
    labelStyle: { color: '#9ca3af', marginBottom: '4px' },
    itemStyle: { color: '#e5e7eb' },
} as const;

/* ── 타입 정의 ── */

export interface ServiceStats {
    approvedOrgs: number;
    withdrawnOrgs?: number;
    totalUsers: number;
    adminCount: number;
    employeeCount: number;
    totalRecords: number;
    totalActivityMinutes: number;
    pendingApps: number;
    themeStats?: {
        dark: number;
        light: number;
        none: number;
    };
    welcomeStats?: {
        rate: number;
        dismissed: number;
        notDismissed: number;
    };
}

export interface MonthlyStatsData {
    monthLabel: string;
    records: number;
    activityMinutes: number;
    activeUsers: number;
    prevRecords: number;
    prevActivityMinutes: number;
    prevActiveUsers: number;
}

export interface OrgData {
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
}

export interface FunnelStep {
    label: string;
    value: number;
    icon: string;
    color: string;
    gradient: string;
    rate: number;
    dropoff: number;
    conversionFromPrev: number;
}

export interface NotifSummaryData {
    total: number;
    read: number;
    unread: number;
    readRate: number;
}

export interface FirstEmployeeStatsData {
    avg: number;
    median: number;
    sameDayRate: number;
    total: number;
}

export type SortKey = 'name' | 'users' | 'records' | 'lastRecordDate';

/**
 * recharts Tooltip formatter 헬퍼.
 * `Formatter<ValueType, NameType>` 시그니처(`value: ValueType | undefined`)와 호환되도록
 * undefined 처리를 중앙화한다.
 */
export function tooltipFormatter(suffix: string, label: string) {
    return (value: number | string | readonly (number | string)[] | undefined) =>
        [`${value ?? ''}${suffix}`, label] as const;
}

/** 숫자 로케일 포맷 + suffix 형태 formatter */
export function tooltipLocaleFormatter(suffix: string, label: string) {
    return (value: number | string | readonly (number | string)[] | undefined) =>
        [`${Number(value ?? 0).toLocaleString()}${suffix}`, label] as const;
}


/** 대시보드 통계 배치 갱신 주기(6시간)의 두 배. 이 이상 벌어지면 배치 실패를 의심한다. */
export const DASHBOARD_STALE_THRESHOLD_MS = 12 * 60 * 60 * 1000;

export interface CacheFreshness {
    /** "3시간 전" 같은 상대 표기 */
    relative: string;
    /** 배치 갱신이 밀리고 있는 상태인지 */
    isStale: boolean;
    /** title 속성에 넣을 절대 시각 */
    absolute: string;
}

/**
 * 통계 캐시 갱신 시각을 사람이 읽는 형태로 바꾼다.
 *
 * 대시보드 숫자는 전부 배치가 미리 계산해 둔 값이라, 배치가 실패해도 화면은 멀쩡해 보이고
 * 직전 값이 그대로 남는다. 갱신 시각을 노출하지 않으면 "낡았다"는 사실 자체를 알 수 없다.
 *
 * @param lastUpdatedAt 캐시 문서의 lastUpdatedAt (ISO 문자열)
 * @param now 기준 시각 (ms) — 렌더 순수성을 위해 호출부가 주입한다
 * @returns 판독 불가하면 null
 */
export function describeCacheFreshness(lastUpdatedAt: string | null, now: number): CacheFreshness | null {
    if (!lastUpdatedAt) return null;
    const updated = new Date(lastUpdatedAt);
    if (Number.isNaN(updated.getTime())) return null;

    const elapsed = Math.max(0, now - updated.getTime());
    const hours = Math.floor(elapsed / (60 * 60 * 1000));
    const relative = hours < 1 ? '방금 전' : hours < 24 ? `${hours}시간 전` : `${Math.floor(hours / 24)}일 전`;

    return {
        relative,
        isStale: elapsed > DASHBOARD_STALE_THRESHOLD_MS,
        absolute: updated.toLocaleString('ko-KR'),
    };
}
