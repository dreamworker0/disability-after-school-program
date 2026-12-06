import { useState, useEffect } from 'react';
import { getBeneficiaryMonthlyActivitiesByBeneficiary } from '../lib/firestore/beneficiaryMonthlyActivities';
import type { BeneficiaryMonthlyActivity } from '../types/beneficiaryMonthlyActivity';
import { logger } from '../lib/logger';

/**
 * 특정 당사자의 월별 활동 데이터(시비 적용 토글 등) 전체를 조회한다.
 * 상세 패널의 "시비 적용 타임라인" 및 현재 월 적용 여부 판정에 사용한다.
 */
export function useBeneficiaryMonthlyActivities(orgId: string, beneficiaryId: string | null) {
  const [monthlyActivities, setMonthlyActivities] = useState<BeneficiaryMonthlyActivity[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!orgId || !beneficiaryId) {
      setMonthlyActivities([]);
      return;
    }
    let cancelled = false;
    setLoading(true);
    getBeneficiaryMonthlyActivitiesByBeneficiary(orgId, beneficiaryId)
      .then(data => {
        if (!cancelled) setMonthlyActivities(data);
      })
      .catch(err => {
        logger.error('[useBeneficiaryMonthlyActivities] 조회 실패', err);
        if (!cancelled) setMonthlyActivities([]);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => { cancelled = true; };
  }, [orgId, beneficiaryId]);

  return { monthlyActivities, loading };
}
