/**
 * 하루 계획틀 슬롯 정규화 로직.
 *
 * DailyPlanTemplateModal 의 인라인 normalize 를 분리한 것으로 동작은 동일하다.
 */

/** 정규화 입력 슬롯 (placeholderText 포함). */
export interface DailyPlanNormalizeInput {
  id: string;
  name: string;
  startTime: string;
  endTime: string;
  placeholderText?: string;
}

/** 정규화 출력 슬롯 (placeholderText 제거). */
export interface DailyPlanNormalizeOutput {
  id: string;
  name: string;
  startTime: string;
  endTime: string;
}

/**
 * 슬롯 배열을 저장용 형태로 정규화한다.
 *
 * 각 항목마다:
 * - name 을 trim 한다.
 * - trim 결과가 빈 문자열이고 placeholderText 가 있으면 placeholderText 로 대체한다.
 *   (placeholderText 가 없으면 빈 문자열 유지)
 * - startTime, endTime 은 그대로 전달한다.
 * - placeholderText 는 출력에서 제외한다.
 */
export function normalizeDailyPlanSlots(
  items: DailyPlanNormalizeInput[],
): DailyPlanNormalizeOutput[] {
  return items.map(t => ({
    id: t.id,
    name: t.name.trim() === '' && t.placeholderText ? t.placeholderText : t.name.trim(),
    startTime: t.startTime,
    endTime: t.endTime,
  }));
}
