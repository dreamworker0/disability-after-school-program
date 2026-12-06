/**
 * 엑셀 시간 셀을 'HH:mm' 문자열로 정규화한다.
 *
 * - 숫자(엑셀 직렬 시간 소수, 예: 0.5 = 12:00)는 24시간×60분으로 환산해 시:분을 만든다.
 *   분 단위로 반올림하며, 시는 24로 모듈러(자정 넘어가도 0~23)하고 분은 0~59 범위로 정규화한다.
 * - 문자열("09:30" 등)은 첫 번째 'H:mm' / 'HH:mm' 패턴만 추출해 시를 2자리로 패딩한다.
 * - 빈 값(null/undefined/'')이거나 형식을 인식할 수 없으면 빈 문자열('')을 반환한다.
 *
 * ActivityRecordBulkUploadModal 의 인라인 toHHmm 을 분리한 것으로 동작은 동일하다.
 */
export function toHHmm(v: unknown): string {
  if (v == null || v === '') return '';
  if (typeof v === 'number') {
    const totalMin = Math.round(v * 24 * 60);
    const h = Math.floor(totalMin / 60) % 24;
    const m = ((totalMin % 60) + 60) % 60;
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  }
  const match = String(v).trim().match(/(\d{1,2}):(\d{2})/);
  return match ? `${match[1].padStart(2, '0')}:${match[2]}` : '';
}
