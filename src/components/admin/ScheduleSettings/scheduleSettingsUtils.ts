/**
 * ScheduleSettings 섹션 공통 유틸 (ScheduleSettingsManager에서 추출)
 */

/** YYYY-MM → YYYY년 MM월 */
export function formatYearMonth(ym: string): string {
    const [year, month] = ym.split('-');
    return `${year}년 ${Number(month)}월`;
}

/** 현재 월을 YYYY-MM 형식으로 반환 */
export function getCurrentYearMonth(): string {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

/** 현재 월 기준으로 해당 설정이 "현재 적용 중"인지 확인 */
export function isCurrentlyActive<T extends { id: string; effectiveFrom: string }>(
    setting: T,
    allSettings: T[]
): boolean {
    const now = new Date();
    const currentYM = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    const applicable = allSettings
        .filter(s => s.effectiveFrom <= currentYM)
        .sort((a, b) => b.effectiveFrom.localeCompare(a.effectiveFrom));
    return applicable[0]?.id === setting.id;
}
