import type { Organization } from '../types/organization';

/**
 * 특정 월(yearMonth)에 적용할 반(group) 목록을 가져옵니다.
 * @param org Organization 데이터
 * @param targetYearMonth 대상 월 (예: '2026-05')
 * @returns 해당 월에 유효한 반 목록 배열
 */
export function getGroupsForYearMonth(org: Organization | null | undefined, targetYearMonth: string): string[] {
  if (!org) return [];

  // groupHistory가 있는 경우 기간별 로직 적용
  if (org.groupHistory && org.groupHistory.length > 0) {
    // targetYearMonth 이하인 이력만 필터링 (미래 이력 제외)
    const pastHistories = org.groupHistory.filter(h => h.yearMonth <= targetYearMonth);
    
    if (pastHistories.length > 0) {
      // 가장 최근 이력(yearMonth 기준 내림차순 정렬 후 첫 번째) 선택
      pastHistories.sort((a, b) => b.yearMonth.localeCompare(a.yearMonth));
      return pastHistories[0].groups;
    }
  }

  // history가 하나도 해당되지 않거나 필드 자체가 없는 경우 fallback (기존 데이터)
  return org.beneficiaryGroups || [];
}
