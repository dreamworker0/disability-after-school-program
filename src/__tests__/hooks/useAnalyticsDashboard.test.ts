import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor, act } from '@testing-library/react';

// 조회 실패(일시적 오류)를 '데이터 없음'으로 오표시하지 않고 error 로 구분하는지 검증한다.
const mockGetActivityRecordsByMonth = vi.fn();
const mockGetVoucherPaymentsByYearMonth = vi.fn();
const mockGetPaymentThresholdSettings = vi.fn();
const mockGetCityGroupTypeSettings = vi.fn();
const mockGetBeneficiaries = vi.fn();

vi.mock('../../lib/firestore/activityRecords', () => ({
    getActivityRecordsByMonth: (...args: unknown[]) => mockGetActivityRecordsByMonth(...args),
}));
vi.mock('../../lib/firestore/voucherPayments', () => ({
    getVoucherPaymentsByYearMonth: (...args: unknown[]) => mockGetVoucherPaymentsByYearMonth(...args),
}));
vi.mock('../../lib/firestore/paymentThresholdSettings', () => ({
    getPaymentThresholdSettings: (...args: unknown[]) => mockGetPaymentThresholdSettings(...args),
}));
vi.mock('../../lib/firestore/cityGroupTypeSettings', () => ({
    getCityGroupTypeSettings: (...args: unknown[]) => mockGetCityGroupTypeSettings(...args),
}));
vi.mock('../../lib/firestore/beneficiaries', () => ({
    getBeneficiaries: (...args: unknown[]) => mockGetBeneficiaries(...args),
}));

// 순수 계산 함수는 결과에 영향 없도록 빈 값으로 고정한다.
vi.mock('../../types/paymentThresholdSetting', () => ({
    getApplicableTiers: () => [],
    getEffectiveTiers: () => [],
}));
vi.mock('../../lib/beneficiaryUtils', () => ({
    getBeneficiaryHoursForMonth: () => ({ allottedHours: 0 }),
}));
vi.mock('../../hooks/monthlyActivityReport/monthlyReportCalculations', () => ({
    aggregateBeneficiarySettlement: () => [],
    aggregateCitySettlement: () => [],
}));
vi.mock('../../lib/logger', () => ({
    logger: { error: vi.fn() },
}));

import { useAnalyticsDashboard } from '../../hooks/useAnalyticsDashboard';

describe('useAnalyticsDashboard — 오류/빈 상태 구분', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mockGetActivityRecordsByMonth.mockResolvedValue([]);
        mockGetVoucherPaymentsByYearMonth.mockResolvedValue([]);
        mockGetPaymentThresholdSettings.mockResolvedValue([]);
        mockGetCityGroupTypeSettings.mockResolvedValue([]);
        mockGetBeneficiaries.mockResolvedValue([]);
    });

    it('바우처 조회가 실패하면 빈 상태가 아니라 error 를 노출한다', async () => {
        mockGetVoucherPaymentsByYearMonth.mockRejectedValueOnce(new Error('unavailable'));

        const { result } = renderHook(() => useAnalyticsDashboard('org1', '2026-06'));

        await waitFor(() => expect(result.current.loading).toBe(false));
        expect(result.current.error).toBeInstanceOf(Error);
        // 실패한 섹션은 빈 배열이지만, error 가 세팅되어 컴포넌트가 '데이터 없음'으로 오표시하지 않는다.
        expect(result.current.beneficiarySettlement).toEqual([]);
    });

    it('모든 조회가 빈 결과면 error 는 null 이다 (진짜 데이터 없음)', async () => {
        const { result } = renderHook(() => useAnalyticsDashboard('org1', '2026-06'));

        await waitFor(() => expect(result.current.loading).toBe(false));
        expect(result.current.error).toBeNull();
        expect(result.current.beneficiarySettlement).toEqual([]);
        expect(result.current.citySettlement).toEqual([]);
    });

    it('월 통계 조회가 실패해도 error 를 노출한다', async () => {
        mockGetActivityRecordsByMonth.mockRejectedValueOnce(new Error('unavailable'));

        const { result } = renderHook(() => useAnalyticsDashboard('org1', '2026-06'));

        await waitFor(() => expect(result.current.loading).toBe(false));
        expect(result.current.error).toBeInstanceOf(Error);
        expect(result.current.monthStats.activityHours).toBe(0);
    });

    it('refetch 로 재조회에 성공하면 error 가 해제된다', async () => {
        mockGetVoucherPaymentsByYearMonth.mockRejectedValueOnce(new Error('unavailable'));

        const { result } = renderHook(() => useAnalyticsDashboard('org1', '2026-06'));
        await waitFor(() => expect(result.current.error).toBeInstanceOf(Error));

        // 다음 호출은 정상 응답(beforeEach 기본 mock: 빈 배열)
        await act(async () => {
            await result.current.refetch();
        });
        expect(result.current.error).toBeNull();
    });
});
