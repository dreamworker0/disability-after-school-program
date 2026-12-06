import { useState, useEffect, useCallback, useRef } from 'react';
import { format } from 'date-fns';
import { fetchMonthlyOrgData, peekMonthlyOrgData } from '../../lib/firestore/monthlyOrgData';
import type { MonthlyOrgData, MonthlyOrgDataOptions } from '../../lib/firestore/monthlyOrgData';
import type { ActivityPlan } from '../../types/activityPlan';
import type { ActivityRecord } from '../../types/activityRecord';
import type { Beneficiary } from '../../types/beneficiary';
import type { User as AppUser } from '../../types/user';
import type { Program } from '../../types/program';
import type { ClassMatching } from '../../types/classMatching';
import type { Organization } from '../../types/organization';

import type { DailyPlanTemplate } from '../../types/dailyPlanTemplate';
import type { BeneficiaryMonthlyActivity } from '../../types/beneficiaryMonthlyActivity';
import type { CityHoursSetting } from '../../types/cityHoursSetting';
import type { VoucherPayment } from '../../types/voucherPayment';
import toast from '../../lib/toast';
import { logger } from '../../lib/logger';
import { MONTHLY_REPORT_FETCH_OPTIONS } from '../../lib/prefetchMonthlyData';
import { isTerminatedBeforeMonth } from '../../lib/beneficiaryPeriod';
import type { ScheduleSetting } from '../../types/scheduleSetting';

// 블록 구성은 프리페치(대시보드에서 미리 데워두기)와 반드시 일치해야 하므로 단일 출처를 공유한다
const FETCH_OPTIONS: MonthlyOrgDataOptions = MONTHLY_REPORT_FETCH_OPTIONS;

export function useMonthlyDataFetch(organizationId: string | undefined, currentMonth: Date) {
  const [plans, setPlans] = useState<ActivityPlan[]>([]);
  const [records, setRecords] = useState<ActivityRecord[]>([]);
  const [beneficiaries, setBeneficiaries] = useState<Beneficiary[]>([]);
  const [classMatchings, setClassMatchings] = useState<ClassMatching[]>([]);
  const [programs, setPrograms] = useState<Program[]>([]);
  const [employees, setEmployees] = useState<AppUser[]>([]);
  const [holidays, setHolidays] = useState<Record<string, string>>({});
  const [organization, setOrganization] = useState<Organization | null>(null);

  const [dailyPlanTemplatesData, setDailyPlanTemplatesData] = useState<DailyPlanTemplate[]>([]);
  const [monthlyActivities, setMonthlyActivities] = useState<BeneficiaryMonthlyActivity[]>([]);
  const [cityHoursSettings, setCityHoursSettings] = useState<CityHoursSetting[]>([]);
  const [scheduleSettings, setScheduleSettings] = useState<ScheduleSetting[]>([]);
  const [vouchers, setVouchers] = useState<VoucherPayment[]>([]);
  const [loading, setLoading] = useState(false);

  // 월 빠른 전환 등으로 페칭이 겹칠 때 늦게 도착한 이전 응답이 상태를 덮지 않도록 한다.
  const fetchSeqRef = useRef(0);

  /**
   * @param opts.skipSnapshot mutation 직후 재조회 시 true.
   *   스냅샷은 mutation 이전 데이터라, 그리면 변경이 잠깐 되돌아간 것처럼 깜빡인다.
   */
  const fetchData = useCallback(async (opts?: { skipSnapshot?: boolean }) => {
      if (!organizationId) return;
      const seq = ++fetchSeqRef.current;
      const yearMonth = format(currentMonth, 'yyyy-MM');

      const applyData = (data: MonthlyOrgData) => {
        setPlans(data.plans ?? []);
        setRecords(data.records ?? []);
        // 과거 월 기록지 출력을 위해 비활성(탈퇴) 이용자도 포함한다.
        // 단, 해당 월보다 나중에 등록된 이용자는 그 달에 존재하지 않았으므로 제외.
        setBeneficiaries((data.beneficiaries ?? []).filter(b => {
          // 종결월이 지난 뒤의 달에는 보고서 대상에서 제외 (종결월까지는 그대로 포함).
          if (isTerminatedBeforeMonth(b, yearMonth)) return false;
          if (b.isActive) return true;
          if (!b.registrationDate) return true;
          return b.registrationDate.substring(0, 7) <= yearMonth;
        }));
        setClassMatchings(data.classMatchings ?? []);
        setPrograms(data.programs ?? []);
        setEmployees(data.members ?? []);
        setHolidays(data.holidays ?? {});
        setOrganization(data.organization ?? null);

        setDailyPlanTemplatesData(data.templates ?? []);
        setMonthlyActivities(data.monthlyActivities ?? []);
        setCityHoursSettings(data.cityHoursSettings ?? []);
        setScheduleSettings(data.scheduleSettings ?? []);
        setVouchers(data.vouchers ?? []);
      };

      // stale-while-revalidate: 마지막 페칭 스냅샷이 있으면 스피너 없이 즉시 그리고,
      // 아래 서버 페칭으로 최신 데이터를 다시 반영한다.
      const cached = opts?.skipSnapshot
        ? null
        : peekMonthlyOrgData(organizationId, yearMonth, FETCH_OPTIONS);
      if (cached) applyData(cached);
      else setLoading(true);

      // 콜드 로딩(메모리 스냅샷 없음): Firestore 로컬(IndexedDB) 캐시로 첫 화면을 먼저 그린다.
      // 월 데이터가 수천 건이라 서버 전체 다운로드가 수 초 걸리는 동안의 빈 화면을 줄인다.
      // 서버 응답이 먼저 도착했으면 캐시 결과는 버린다.
      let serverApplied = false;
      if (!cached && !opts?.skipSnapshot) {
        fetchMonthlyOrgData(organizationId, yearMonth, FETCH_OPTIONS, { source: 'cache' })
          .then(cacheData => {
            if (serverApplied || seq !== fetchSeqRef.current) return;
            if ((cacheData.plans?.length ?? 0) === 0 && (cacheData.records?.length ?? 0) === 0) return;
            applyData(cacheData);
            setLoading(false);
          })
          .catch(() => { /* 캐시 선표시 실패는 무시 — 서버 페칭이 곧 그린다 */ });
      }

      try {
        const data = await fetchMonthlyOrgData(organizationId, yearMonth, FETCH_OPTIONS);
        if (seq !== fetchSeqRef.current) return;
        serverApplied = true;
        applyData(data);
      } catch (error) {
        if (seq !== fetchSeqRef.current) return;
        logger.error('Error fetching data:', error);
        toast.error('데이터를 불러오지 못했습니다.');
      } finally {
        if (seq === fetchSeqRef.current) setLoading(false);
      }
  }, [currentMonth, organizationId]);

  useEffect(() => { fetchData(); }, [fetchData]);

  return {
    plans,
    records,
    setRecords,
    beneficiaries,
    classMatchings,
    programs,
    employees,
    holidays,
    organization,

    dailyPlanTemplatesData,
    monthlyActivities,
    cityHoursSettings,
    scheduleSettings,
    vouchers,
    loading,
    // refetch 는 기록 수정 등 mutation 직후 호출되므로 스냅샷을 건너뛴다.
    refetch: useCallback(() => fetchData({ skipSnapshot: true }), [fetchData])
  };
}
