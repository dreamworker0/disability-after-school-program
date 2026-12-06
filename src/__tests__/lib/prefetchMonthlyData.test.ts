import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('../../lib/firestore/monthlyOrgData', () => ({
  fetchMonthlyOrgData: vi.fn(),
  peekMonthlyOrgData: vi.fn(),
}));

import { schedulePrefetchMonthlyData, clearPrefetchAttempts, MONTHLY_REPORT_FETCH_OPTIONS } from '../../lib/prefetchMonthlyData';
import { fetchMonthlyOrgData, peekMonthlyOrgData } from '../../lib/firestore/monthlyOrgData';

const ORG = 'org-1';

/** 지연 타이머(setTimeout + idle 폴백)를 모두 소진하고 비동기 큐를 비운다 */
async function flushPrefetch() {
  await vi.advanceTimersByTimeAsync(5000);
}

describe('schedulePrefetchMonthlyData', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    clearPrefetchAttempts();
    vi.useFakeTimers();
    vi.mocked(peekMonthlyOrgData).mockReturnValue(null);
    vi.mocked(fetchMonthlyOrgData).mockResolvedValue({});
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('유휴 시점에 활동기록지 블록 + customHolidays 블록을 데워둔다', async () => {
    schedulePrefetchMonthlyData(ORG);
    expect(fetchMonthlyOrgData).not.toHaveBeenCalled(); // 즉시 실행하지 않는다 (대시보드 로딩과 경합 방지)

    await flushPrefetch();

    expect(fetchMonthlyOrgData).toHaveBeenCalledTimes(2);
    expect(vi.mocked(fetchMonthlyOrgData).mock.calls[0][2]).toEqual(MONTHLY_REPORT_FETCH_OPTIONS);
    expect(vi.mocked(fetchMonthlyOrgData).mock.calls[1][2]).toEqual({ customHolidays: true });
  });

  it('같은 기관×월은 세션당 1회만 시도한다', async () => {
    schedulePrefetchMonthlyData(ORG);
    schedulePrefetchMonthlyData(ORG);
    await flushPrefetch();
    expect(fetchMonthlyOrgData).toHaveBeenCalledTimes(2);

    schedulePrefetchMonthlyData(ORG);
    await flushPrefetch();
    expect(fetchMonthlyOrgData).toHaveBeenCalledTimes(2);
  });

  it('스냅샷이 이미 차 있으면 네트워크를 쓰지 않는다', async () => {
    vi.mocked(peekMonthlyOrgData).mockReturnValue({});
    schedulePrefetchMonthlyData(ORG);
    await flushPrefetch();
    expect(fetchMonthlyOrgData).not.toHaveBeenCalled();
  });

  it('실패하면 다음 호출에서 재시도할 수 있다', async () => {
    vi.mocked(fetchMonthlyOrgData).mockRejectedValueOnce(new Error('network'));
    schedulePrefetchMonthlyData(ORG);
    await flushPrefetch();
    expect(fetchMonthlyOrgData).toHaveBeenCalledTimes(1);

    schedulePrefetchMonthlyData(ORG);
    await flushPrefetch();
    // 재시도: 실패한 1회 + 재시도분 2회
    expect(fetchMonthlyOrgData).toHaveBeenCalledTimes(3);
  });
});
