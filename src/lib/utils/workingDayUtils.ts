/**
 * workingDayUtils — 일정 설정 이력 기반 작업일 판단 유틸리티
 *
 * 특정 월(YYYY-MM)에 적용되는 일정 설정을 찾아 반환합니다.
 * effectiveFrom이 targetYearMonth 이하인 항목 중 가장 최근 것이 적용됩니다.
 */
import type { ScheduleSetting } from '../../types/scheduleSetting';

/**
 * 특정 월(YYYY-MM)에 적용되는 일정 설정을 반환합니다.
 * 이력이 없거나 해당 월보다 이른 이력이 없으면 null을 반환합니다.
 */
export function getEffectiveScheduleSetting(
    settings: ScheduleSetting[],
    yearMonth: string // "YYYY-MM"
): ScheduleSetting | null {
    const applicable = settings
        // effectiveFrom 이 빈 문자열인 항목(파싱 폴백)은 모든 달에 매칭돼 버리므로 제외한다.
        .filter(s => !!s.effectiveFrom && s.effectiveFrom <= yearMonth)
        .sort((a, b) => b.effectiveFrom.localeCompare(a.effectiveFrom));

    return applicable[0] ?? null;
}

/**
 * 현재 월에 적용되는 설정을 반환합니다.
 */
export function getCurrentEffectiveSetting(settings: ScheduleSetting[]): ScheduleSetting | null {
    const now = new Date();
    const currentYearMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    return getEffectiveScheduleSetting(settings, currentYearMonth);
}

/**
 * 특정 월에 적용할 주말/공휴일 제외 여부를 확정합니다.
 *
 * 우선순위: 설정 이력(scheduleSettings) → 기관 문서의 레거시 필드 → 기본값(둘 다 제외).
 * 설정 UI(설정 > 활동계획 기본 설정)는 이력만 갱신하므로, 달력·일괄생성 등 화면은
 * 반드시 이 함수로 값을 얻어야 설정과 화면이 어긋나지 않는다.
 *
 * @param yearMonth - "YYYY-MM"
 * @param orgFallback - 기관 문서의 excludeWeekends/excludeHolidays (이력이 없을 때만 사용)
 */
export function resolveExclusionSettings(
    settings: ScheduleSetting[],
    yearMonth: string,
    orgFallback?: { excludeWeekends?: boolean; excludeHolidays?: boolean }
): { excludeWeekends: boolean; excludeHolidays: boolean } {
    const setting = getEffectiveScheduleSetting(settings, yearMonth);
    return {
        excludeWeekends: setting?.excludeWeekends ?? orgFallback?.excludeWeekends ?? true,
        excludeHolidays: setting?.excludeHolidays ?? orgFallback?.excludeHolidays ?? true,
    };
}

/**
 * 특정 날짜(YYYY-MM-DD)가 설정 이력 기준으로 작업일인지 판단합니다.
 * @param dateStr - "YYYY-MM-DD" 형식의 날짜 문자열
 * @param settings - 기관 일정 설정 이력 (내림차순 정렬)
 * @param customHolidayDates - 기관 커스텀 휴일 날짜 목록 ("YYYY-MM-DD")
 * @param publicHolidayDates - 법정 공휴일 날짜 목록 ("YYYY-MM-DD")
 * @param orgFallback - 기관 문서의 excludeWeekends/excludeHolidays (이력이 없는 달에만 사용,
 *                      `resolveExclusionSettings` 와 같은 우선순위)
 * @returns 작업일이면 true, 휴일이면 false
 */
export function isWorkingDay(
    dateStr: string,
    settings: ScheduleSetting[],
    customHolidayDates: string[],
    publicHolidayDates: string[],
    orgFallback?: { excludeWeekends?: boolean; excludeHolidays?: boolean }
): boolean {
    const yearMonth = dateStr.substring(0, 7); // "YYYY-MM"

    // 설정 이력 → 기관 문서 폴백 → 기본값(주말/공휴일 제외)
    const { excludeWeekends, excludeHolidays } = resolveExclusionSettings(settings, yearMonth, orgFallback);

    const date = new Date(dateStr);
    const dayOfWeek = date.getDay(); // 0=일, 6=토

    // 주말 제외
    if (excludeWeekends && (dayOfWeek === 0 || dayOfWeek === 6)) {
        return false;
    }

    // 커스텀 휴일 제외 (설정과 무관하게 항상 적용)
    if (customHolidayDates.includes(dateStr)) {
        return false;
    }

    // 법정 공휴일 제외
    if (excludeHolidays && publicHolidayDates.includes(dateStr)) {
        return false;
    }

    return true;
}

/** 'YYYY-MM' 의 일수 */
function daysInYearMonth(yearMonth: string): number {
    const [year, month] = yearMonth.split('-').map(Number);
    return new Date(year, month, 0).getDate();
}

/** 'YYYY-MM' + 일(day) → 'YYYY-MM-DD' (Date 파싱을 거치지 않아 시간대 영향이 없다) */
function dayOf(yearMonth: string, day: number): string {
    return `${yearMonth}-${String(day).padStart(2, '0')}`;
}

/**
 * 어떤 달의 화면을 열 때 **기본으로 보여 줄 날짜**를 고른다.
 *
 * 무조건 오늘로 열면 그 기관이 운영하지 않는 날(주말·공휴일·기관 휴일)에는 배정도
 * 계획도 없는 빈 화면이 뜬다. 왜 비었는지 알 수 없어 사용자가 화살표를 눌러 가며
 * 운영일을 찾아야 했다. 그래서 **그 달 안에서** 가장 자연스러운 운영일을 고른다.
 *
 * - 이번 달  : 오늘부터 거슬러 올라가며 첫 운영일(=가장 최근 운영일).
 *              달 초라 뒤가 없으면 오늘 이후로 나아가며 찾는다.
 * - 지난 달  : 그 달의 마지막 운영일 (그 달에서 마지막으로 일한 날).
 * - 다음 달  : 그 달의 첫 운영일 (앞으로 처음 일할 날).
 *
 * 운영일을 하나도 못 찾으면(설정이 그 달 전체를 휴일로 만든 경우) 빈 값 대신
 * 그 달 안의 날짜를 돌려준다 — 화면이 날짜 없이 열리는 편이 더 나쁘다.
 *
 * 날짜 문자열만 다루는 순수 함수다. 판정은 `isOperatingDay` 로 주입받아,
 * 기관 설정(주말·공휴일 제외 여부)과 휴일 목록을 호출부가 정한다.
 *
 * @param yearMonth 'YYYY-MM' — 화면에서 보고 있는 달
 * @param todayStr  'YYYY-MM-DD' — 오늘 (로컬 기준)
 */
export function resolveDefaultPlanDate(
    yearMonth: string,
    todayStr: string,
    isOperatingDay: (dateStr: string) => boolean,
): string {
    const lastDay = daysInYearMonth(yearMonth);
    const currentYearMonth = todayStr.slice(0, 7);

    const searchBack = (fromDay: number): string | null => {
        for (let d = fromDay; d >= 1; d--) {
            const candidate = dayOf(yearMonth, d);
            if (isOperatingDay(candidate)) return candidate;
        }
        return null;
    };
    const searchForward = (fromDay: number): string | null => {
        for (let d = fromDay; d <= lastDay; d++) {
            const candidate = dayOf(yearMonth, d);
            if (isOperatingDay(candidate)) return candidate;
        }
        return null;
    };

    if (yearMonth === currentYearMonth) {
        const todayDay = Number(todayStr.slice(8, 10));
        return searchBack(todayDay) ?? searchForward(todayDay + 1) ?? todayStr;
    }
    if (yearMonth < currentYearMonth) {
        return searchBack(lastDay) ?? dayOf(yearMonth, lastDay);
    }
    return searchForward(1) ?? dayOf(yearMonth, 1);
}

/**
 * 특정 월의 작업일 목록을 반환합니다.
 */
export function getWorkingDaysInMonth(
    yearMonth: string,
    settings: ScheduleSetting[],
    customHolidayDates: string[],
    publicHolidayDates: string[]
): string[] {
    const [year, month] = yearMonth.split('-').map(Number);
    const daysInMonth = new Date(year, month, 0).getDate();
    const result: string[] = [];

    for (let day = 1; day <= daysInMonth; day++) {
        const dateStr = `${yearMonth}-${String(day).padStart(2, '0')}`;
        if (isWorkingDay(dateStr, settings, customHolidayDates, publicHolidayDates)) {
            result.push(dateStr);
        }
    }

    return result;
}
