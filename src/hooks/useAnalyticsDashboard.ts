import { useState, useEffect, useCallback } from 'react';
import { getActivityRecordsByMonth } from '../lib/firestore/activityRecords';
import type { ActivityRecord } from '../types/activityRecord';
import { getBeneficiaries } from '../lib/firestore/beneficiaries';
import { getVoucherPaymentsByYearMonth } from '../lib/firestore/voucherPayments';
import { getPaymentThresholdSettings } from '../lib/firestore/paymentThresholdSettings';
import { getCityGroupTypeSettings } from '../lib/firestore/cityGroupTypeSettings';
import { getApplicableTiers, getEffectiveTiers, type PaymentThresholdTier } from '../types/paymentThresholdSetting';
import { getBeneficiaryHoursForMonth } from '../lib/beneficiaryUtils';
import {
  aggregateBeneficiarySettlement,
  aggregateCitySettlement,
  type BeneficiarySettlement,
  type CityBeneficiarySettlement,
} from './monthlyActivityReport/monthlyReportCalculations';
import { logger } from '../lib/logger';

export type { BeneficiarySettlement, CityBeneficiarySettlement };

// ─── 타입 정의 ────────────────────────────────────────────────────────────────

export interface MonthStats {
  activityHours: number;
}

// ─── 유틸리티 ─────────────────────────────────────────────────────────────────

function calcHours(startTime?: string | null, endTime?: string | null): number {
  if (!startTime || !endTime) return 0;
  const [sh, sm] = startTime.split(':').map(Number);
  const [eh, em] = endTime.split(':').map(Number);
  const mins = (eh * 60 + em) - (sh * 60 + sm);
  return mins > 0 ? mins / 60 : 0;
}

// ─── 단일 달 통계 조회 ────────────────────────────────────────────────────────
// 같은 org+월 데이터를 직접 풀스캔하지 않고 getActivityRecordsByMonth(델타 캐시 + 60초
// localCache)를 공유한다 — 재진입/월 이동 시 전체 재과금 대신 변경분 읽기만 발생.
async function fetchMonthStats(orgId: string, ym: string): Promise<{ aHours: number; records: ActivityRecord[] }> {
  const records = await getActivityRecordsByMonth(orgId, ym);

  let aHours = 0;
  records.forEach(r => {
    aHours += calcHours(r.startTime, r.endTime);
  });

  return { aHours, records };
}

// ─── 메인 훅 ──────────────────────────────────────────────────────────────────

export function useAnalyticsDashboard(orgId: string, yearMonth: string) {
  const [loading, setLoading] = useState(false);
  // 로드 실패와 '데이터 없음'을 구분한다 — 일시적 오류를 빈 배열로 치환하면
  // 화면에 "데이터 없음"으로 오표시된다(실제로는 실패). 오류 시 error 를 세팅해
  // 컴포넌트가 재시도 UI 를 띄우게 한다.
  const [error, setError] = useState<Error | null>(null);
  const [monthStats, setMonthStats] = useState<MonthStats>({
    activityHours: 0,
  });
  const [beneficiarySettlement, setBeneficiarySettlement] = useState<BeneficiarySettlement[]>([]);
  const [citySettlement, setCitySettlement] = useState<CityBeneficiarySettlement[]>([]);
  const [paymentTiers, setPaymentTiers] = useState<PaymentThresholdTier[]>([]);
  const [paymentTiersDefaulted, setPaymentTiersDefaulted] = useState(false);

  const fetchAll = useCallback(async () => {
    if (!orgId) return;
    setLoading(true);
    setError(null);

    // 어느 섹션이든 실패하면 표시가 아니라 오류로 다뤄 재시도를 유도한다.
    let sectionFailed = false;

    try {
      // ── 1. 현재 달 활동기록 + 요약 통계 (단일 달 조회) ────────────────────
      let currentRecords: ActivityRecord[] = [];
      try {
        const { aHours, records } = await fetchMonthStats(orgId, yearMonth);
        currentRecords = records;
        setMonthStats({ activityHours: Math.round(aHours * 10) / 10 });
      } catch (e) {
        logger.error('[useAnalyticsDashboard] 월 통계 로드 실패:', e, { orgId, yearMonth });
        setMonthStats({ activityHours: 0 });
        sectionFailed = true;
      }

      // ── 2. 당사자별 누적 환산시간/총금액 + 인정결제 기준 달성 (선택한 달 기준) ──
      // 6개월 fan-out 없이 선택한 달 1회만 조회한다. 실패해도 위 통계는 유지.
      try {
        const [vouchers, thresholdSettings, groupTypeSettings, beneficiaries] = await Promise.all([
          getVoucherPaymentsByYearMonth(orgId, yearMonth),
          getPaymentThresholdSettings(orgId).catch(() => []),
          getCityGroupTypeSettings(orgId).catch(() => []),
          getBeneficiaries(orgId).catch(() => []),
        ]);
        // 저장된 기준이 없는 달도 시스템 기본 80%로 폴백 → 어떤 달이든 결제율 달성 여부 표시
        const savedTiers = getApplicableTiers(thresholdSettings, yearMonth);
        setPaymentTiers(getEffectiveTiers(thresholdSettings, yearMonth));
        setPaymentTiersDefaulted(savedTiers.length === 0); // 저장 기준 없이 기본값 적용됨

        // 당사자명(공백 제거)으로 기준시간(해당 월 배정시간)을 붙인다 — 결제율 달성 판정용.
        const byName = new Map(beneficiaries.map(b => [b.name.replace(/\s/g, ''), b]));

        const settlement = aggregateBeneficiarySettlement(vouchers).map(s => {
          const matched = byName.get(s.beneficiaryName.replace(/\s/g, ''));
          const allottedHours = matched
            ? getBeneficiaryHoursForMonth(matched, yearMonth).allottedHours
            : null;
          return { ...s, allottedHours };
        });
        setBeneficiarySettlement(settlement);

        // ── 시비 정산: 실제 활동기록 국비 초과분 × 그룹형태 단가 ──────────────
        // 국비 표(바우처 기준)와 달리 시비는 활동기록(currentRecords)에서 산정한다.
        // 동명이인이 있으면 이름 매칭 시 활동시간이 합산되어 오정산되므로 고유 id 로 집계한다.
        const activityHoursById = new Map<string, number>();
        currentRecords.forEach(r => {
          if (!r.beneficiaryId) return;
          activityHoursById.set(
            r.beneficiaryId,
            (activityHoursById.get(r.beneficiaryId) ?? 0) + calcHours(r.startTime, r.endTime),
          );
        });
        setCitySettlement(aggregateCitySettlement(beneficiaries, activityHoursById, groupTypeSettings, yearMonth));
      } catch (e) {
        logger.error('[useAnalyticsDashboard] 바우처 결제 집계 실패:', e, { orgId, yearMonth });
        setBeneficiarySettlement([]);
        setCitySettlement([]);
        setPaymentTiers([]);
        setPaymentTiersDefaulted(false);
        sectionFailed = true;
      }
    } catch (e) {
      logger.error('[useAnalyticsDashboard] 통계 로드 실패:', e, { orgId, yearMonth });
      sectionFailed = true;
    } finally {
      if (sectionFailed) {
        setError(new Error('통계 데이터를 불러오지 못했습니다.'));
      }
      setLoading(false);
    }
  }, [orgId, yearMonth]);

  useEffect(() => {
    fetchAll();
  }, [fetchAll]);

  return {
    loading,
    error,
    monthStats,
    beneficiarySettlement,
    citySettlement,
    paymentTiers,
    paymentTiersDefaulted,
    refetch: fetchAll,
  };
}
