/**
 * 활동기록지·활동계획 관리의 당월 데이터를 백그라운드로 미리 받아
 * 메모리 스냅샷(SWR)을 데워두는 프리페치.
 *
 * 관리자가 대시보드에 들어와 있는 동안 실행되어, 이후 해당 메뉴의 세션 첫 진입이
 * 스냅샷 히트로 즉시 렌더링되게 한다. 대시보드 자체 로딩과 경합하지 않도록
 * 유휴 시점으로 미루고, 세션당 (기관×월) 1회만 시도한다.
 */
import { format } from 'date-fns';
import { fetchMonthlyOrgData, peekMonthlyOrgData } from './firestore/monthlyOrgData';
import type { MonthlyOrgDataOptions } from './firestore/monthlyOrgData';
import { logger } from './logger';

/** 활동기록지 페칭 블록 구성 — useMonthlyDataFetch 가 이 상수를 그대로 사용한다(어긋나면 peek 미스로 프리페치가 무효) */
export const MONTHLY_REPORT_FETCH_OPTIONS: MonthlyOrgDataOptions = {
  plans: true,
  records: true,
  beneficiaries: true,
  classMatchings: true,
  programs: true,
  members: true,
  publicHolidays: true,
  organization: true,
  templates: true,
  monthlyActivities: true,
  cityHours: true,
  vouchers: true,
  scheduleSettings: true,
};

/**
 * 활동계획 관리(useActivityPlanManager) peek 에 추가로 필요한 블록.
 * 휴일 맵은 'holidays:custom'/'holidays:public' 별도 키라 customHolidays 만 따로 받는다.
 * (대용량 블록은 위 REPORT_OPTIONS 호출이 이미 스냅샷에 채워둔다)
 */
const PLAN_EXTRA_OPTIONS: MonthlyOrgDataOptions = { customHolidays: true };

const attempted = new Set<string>();

/** 테스트 전용: 시도 기록 초기화 */
export function clearPrefetchAttempts(): void {
  attempted.clear();
}

export function schedulePrefetchMonthlyData(orgId: string): void {
  const yearMonth = format(new Date(), 'yyyy-MM');
  const key = `${orgId}|${yearMonth}`;
  if (attempted.has(key)) return;
  attempted.add(key);

  const run = async () => {
    try {
      // 이미 해당 메뉴를 다녀와 스냅샷이 차 있으면 네트워크를 쓰지 않는다
      if (!peekMonthlyOrgData(orgId, yearMonth, MONTHLY_REPORT_FETCH_OPTIONS)) {
        await fetchMonthlyOrgData(orgId, yearMonth, MONTHLY_REPORT_FETCH_OPTIONS);
      }
      if (!peekMonthlyOrgData(orgId, yearMonth, PLAN_EXTRA_OPTIONS)) {
        await fetchMonthlyOrgData(orgId, yearMonth, PLAN_EXTRA_OPTIONS);
      }
    } catch (err) {
      // 프리페치 실패는 치명적이지 않다 — 다음 대시보드 진입에서 재시도할 수 있게 되돌린다
      attempted.delete(key);
      logger.warn('[prefetch] 월 데이터 프리페치 실패:', err);
    }
  };

  // 대시보드 자체 데이터 로딩과 경합하지 않도록 잠시 뒤 유휴 시점에 실행
  const idle = typeof requestIdleCallback === 'function'
    ? requestIdleCallback
    : (cb: () => void) => setTimeout(cb, 1000);
  setTimeout(() => idle(() => { void run(); }), 2500);
}
