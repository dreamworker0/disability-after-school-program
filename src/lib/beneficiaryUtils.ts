import type { Beneficiary } from '../types/beneficiary';

/**
 * 이용자 문서를 찾지 못했을 때 이름 자리에 표시할 문구.
 * 이용자를 삭제해도 그 이용자를 참조하는 문서(반별 매칭 등)가 남을 수 있는데,
 * 이때 Firestore 문서 ID가 이름처럼 화면에 노출되는 것을 막는다.
 */
export const DELETED_BENEFICIARY_LABEL = '(삭제된 이용자)';

export interface BeneficiaryHoursInfo {
  allottedHours: number;
  cityHours: number | null;
  /** 시비 그룹형태 이름 (이력 우선). 없으면 null. */
  cityGroupType: string | null;
  isActive: boolean;
}

/**
 * 특정 연월(YYYY-MM) 기준으로 당사자에게 유효했던 배정 시간 및 정책 정보를 구합니다.
 * 히스토리 배열(appliedYearMonth 기준)을 검색하여 해당 연월 이하의 가장 최신 이력을 반환합니다.
 * 매칭되는 이력이 없는 경우 당사자의 기본 값을 Fallback으로 사용합니다.
 *
 * @param beneficiary 당사자(이용자) 객체
 * @param yearMonth 조회 대상 연월 (예: "2026-05")
 */
export function getBeneficiaryHoursForMonth(
  beneficiary: Beneficiary,
  yearMonth: string
): BeneficiaryHoursInfo {
  const defaultInfo: BeneficiaryHoursInfo = {
    allottedHours: beneficiary.allottedHours,
    cityHours: beneficiary.cityHours ?? null,
    cityGroupType: beneficiary.cityGroupType ?? null,
    isActive: beneficiary.isActive,
  };

  if (!beneficiary.history || beneficiary.history.length === 0) {
    return defaultInfo;
  }

  // yearMonth (YYYY-MM) 이하인 이력들만 필터링
  const applicableHistory = beneficiary.history.filter(
    (h) => h.appliedYearMonth && h.appliedYearMonth <= yearMonth
  );

  if (applicableHistory.length === 0) {
    // 만약 해당 월 혹은 그 이전의 이력이 전혀 없다면, 기본 필드를 Fallback으로 반환합니다.
    return defaultInfo;
  }

  // 1. 적용 연월(appliedYearMonth) 기준 내림차순 정렬
  // 2. 만약 동일한 월에 여러 이력이 있는 경우, 조작 일시(updatedAt) 기준 내림차순 정렬
  applicableHistory.sort((a, b) => {
    const monthCompare = b.appliedYearMonth.localeCompare(a.appliedYearMonth);
    if (monthCompare !== 0) return monthCompare;
    return (b.updatedAt || '').localeCompare(a.updatedAt || '');
  });

  const activeHistory = applicableHistory[0];

  return {
    allottedHours: activeHistory.allottedHours,
    cityHours: activeHistory.cityHours ?? null,
    cityGroupType: activeHistory.cityGroupType ?? null,
    isActive: activeHistory.isActive,
  };
}
