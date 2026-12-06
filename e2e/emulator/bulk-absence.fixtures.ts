// bulk-absence 스펙·시드·정리 스크립트가 공유하는 고정값.
// firebase-admin 을 import 하지 않으므로 playwright 로더에서 불러와도 안전하다.

/** 고정 과거 달 — 오늘 날짜와 무관하게 결정적이고, 당월/전월을 쓰는 다른 스펙과 겹치지 않는다. */
export const BA_YEAR_MONTH = '2026-03';

export const BA_BENEFICIARY = { id: 'e2e-ba-ben', name: '결석일괄' } as const;
export const BA_MATCH_ID = 'e2e-ba-match';

/** 기간 안 평일(화)을 기관 휴무로 지정 */
export const BA_HOLIDAY = { id: 'e2e-ba-holiday', date: '2026-03-10', name: 'E2E 기관휴무' } as const;

/** 기간 안 평일(금)에 이미 있는 실적 — 결석 등록에서 건너뛰고, 되돌리기에서도 남아야 한다. */
export const BA_EXISTING_RECORD = { id: 'e2e-ba-existing', date: '2026-03-06' } as const;

/**
 * 같은 날 관리자가 숨긴 계획 칸(hidden) — 일괄 등록 표식(bulkAbsenceBatchId)이 없다.
 * 되돌리기가 표식 있는 문서만 지우는지 확인한다. (예전에는 기간 안의 hidden/absent 를 모두 지웠다)
 */
export const BA_MANUAL_HIDDEN = { id: 'e2e-ba-manual-hidden', date: '2026-03-06', timeSlot: '오후1' } as const;
