/**
 * 당사자의 서비스 기간(등록일자 ~ 종결일자) 판정 헬퍼.
 *
 * 규칙:
 * - 등록일자 이전에는 서비스 대상이 아니다(기존 동작).
 * - 종결일자 **당일까지는** 입력할 수 있고, 그 날짜가 지나면 대상에서 빠진다.
 * - 월 단위 화면(반 매칭·월간활동보고서 등)은 종결월까지 포함한다.
 *   예) 종결일자 2026-08-31 → 2026-08까지 정상, 2026-09부터 제외.
 *   예) 종결일자 2026-08-15 → 2026-08 목록에는 남고, 8/16 이후 날짜만 입력 불가.
 *
 * 날짜 값은 'YYYY-MM-DD' 또는 Timestamp에서 변환된 ISO 문자열일 수 있으므로
 * 항상 앞부분만 잘라 문자열 비교한다(기존 registrationDate 비교와 동일한 방식).
 */

/** 서비스 기간 판정에 필요한 최소 필드 */
export interface BeneficiaryPeriodFields {
  registrationDate?: string;
  terminationDate?: string;
}

const toDay = (value?: string | null): string => (value ? value.substring(0, 10) : '');
const toMonth = (value?: string | null): string => (value ? value.substring(0, 7) : '');

/** 종결일자가 해당 월(YYYY-MM)보다 이전인가 — true면 그 달에는 더 이상 대상이 아니다. */
export function isTerminatedBeforeMonth(b: BeneficiaryPeriodFields, yearMonth: string): boolean {
  const terminated = toMonth(b.terminationDate);
  return !!terminated && terminated < yearMonth;
}

/** 종결일자가 해당 날짜보다 이전인가 — true면 그 날짜에는 입력할 수 없다(종결일 당일은 가능). */
export function isTerminatedBeforeDate(b: BeneficiaryPeriodFields, date: string): boolean {
  const terminated = toDay(b.terminationDate);
  return !!terminated && terminated < toDay(date);
}

/** 해당 월의 서비스 대상인가 (등록월 이후 && 종결월 이전이 아님) */
export function isInServiceForMonth(b: BeneficiaryPeriodFields, yearMonth: string): boolean {
  const registered = toMonth(b.registrationDate);
  if (registered && registered > yearMonth) return false;
  return !isTerminatedBeforeMonth(b, yearMonth);
}

/** 해당 날짜의 서비스 대상인가 (등록일 이후 && 종결일이 지나지 않음) */
export function isInServiceOnDate(b: BeneficiaryPeriodFields, date: string): boolean {
  const day = toDay(date);
  const registered = toDay(b.registrationDate);
  if (registered && registered > day) return false;
  return !isTerminatedBeforeDate(b, day);
}
