import { useMemo, useCallback } from 'react';
import { startOfMonth, endOfMonth, eachDayOfInterval } from 'date-fns';
import { DEFAULT_TEMPLATE } from './utils';
import { computeDiscrepancies, computeReportData } from './monthlyReportCalculations';
import type { ActivityPlan } from '../../types/activityPlan';
import type { ActivityRecord } from '../../types/activityRecord';
import type { Beneficiary } from '../../types/beneficiary';
import type { User as AppUser } from '../../types/user';
import type { Program } from '../../types/program';
import type { ClassMatching } from '../../types/classMatching';
import type { Organization } from '../../types/organization';

import type { BeneficiaryMonthlyActivity } from '../../types/beneficiaryMonthlyActivity';
import type { CityHoursSetting } from '../../types/cityHoursSetting';
import type { DailyPlanTemplate } from '../../types/dailyPlanTemplate';
import type { VoucherPayment } from '../../types/voucherPayment';
import type { ScheduleSetting } from '../../types/scheduleSetting';
import { resolveExclusionSettings } from '../../lib/utils/workingDayUtils';
import { format } from 'date-fns';

export interface CalculationParams {
  currentMonth: Date;
  selectedClient: string;
  plans: ActivityPlan[];
  records: ActivityRecord[];
  beneficiaries: Beneficiary[];
  classMatchings: ClassMatching[];
  programs: Program[];
  employees: AppUser[];
  holidays: Record<string, string>;
  organization: Organization | null;

  dailyPlanTemplatesData?: DailyPlanTemplate[];
  monthlyActivities?: BeneficiaryMonthlyActivity[];
  cityHoursSettings?: CityHoursSetting[];
  vouchers?: VoucherPayment[];
  /** 주말·공휴일 제외 설정 이력. 그 달에 적용되는 항목으로 주말 포함 여부를 정한다. */
  scheduleSettings?: ScheduleSetting[];
}

export function useMonthlyCalculations({
  currentMonth,
  selectedClient,
  plans,
  records,
  beneficiaries,
  classMatchings,
  programs,
  employees,
  holidays,
  organization,

  dailyPlanTemplatesData,
  monthlyActivities = [],
  cityHoursSettings = [],
  vouchers = [],
  scheduleSettings = []
}: CalculationParams) {
  // 그 달에 적용되는 주말 제외 여부 — 설정 이력이 우선, 없으면 기관 문서의 레거시 필드.
  const excludeWeekends = useMemo(
    () => resolveExclusionSettings(scheduleSettings, format(currentMonth, 'yyyy-MM'), {
      excludeWeekends: organization?.excludeWeekends,
      excludeHolidays: organization?.excludeHolidays,
    }).excludeWeekends,
    [scheduleSettings, currentMonth, organization?.excludeWeekends, organization?.excludeHolidays],
  );
  // 반별 매칭된 이용자 목록
  const activeClients = useMemo(() => {
    const matchedBeneficiaryIds = new Set(classMatchings.filter(m => m.group).map(m => m.beneficiaryId));
    return beneficiaries.filter(b => matchedBeneficiaryIds.has(b.id));
  }, [beneficiaries, classMatchings]);

  const client = beneficiaries.find(b => b.id === selectedClient);
  const matching = classMatchings.find(m => m.beneficiaryId === selectedClient);
  const assignedStaff = employees.find(e => e.id === matching?.staffId);
  // 출력 헤더(작성자·담당 제공인력)용: 등록 직원이 없으면 미등록 담당자명으로 폴백
  const assignedStaffName = assignedStaff?.name || matching?.staffNameOverride || '';

  const daysInMonth = useMemo(() => eachDayOfInterval({
    start: startOfMonth(currentMonth),
    end: endOfMonth(currentMonth)
  }), [currentMonth]);

  // [인덱싱 기반 최적화]
  const plansByDate = useMemo(() => {
    const map = new Map<string, ActivityPlan[]>();
    plans.forEach(p => {
      if (!map.has(p.date)) map.set(p.date, []);
      map.get(p.date)!.push(p);
    });
    return map;
  }, [plans]);

  const recordsByDate = useMemo(() => {
    const map = new Map<string, ActivityRecord[]>();
    records.forEach(r => {
      if (!map.has(r.date)) map.set(r.date, []);
      map.get(r.date)!.push(r);
    });
    return map;
  }, [records]);

  const clientMapByName = useMemo(() => {
    const map = new Map<string, Beneficiary>();
    activeClients.forEach(c => map.set(c.name.replace(/\s/g, ''), c));
    return map;
  }, [activeClients]);

  const activeTemplate = useMemo(() => {
    return organization?.dailyPlanTemplate && organization.dailyPlanTemplate.length > 0 
      ? organization.dailyPlanTemplate 
      : DEFAULT_TEMPLATE;
  }, [organization]);

  const matchingsByClient = useMemo(() => {
    const map = new Map<string, string>();
    classMatchings.forEach(m => {
      if (m.group) map.set(m.beneficiaryId, m.group);
    });
    return map;
  }, [classMatchings]);

  const discrepancies = useMemo(() => computeDiscrepancies({
    activeClients, clientMapByName, matchingsByClient, daysInMonth,
    plansByDate, recordsByDate, holidays, activeTemplate, dailyPlanTemplatesData, monthlyActivities,
    vouchers, excludeWeekends,
  }), [activeClients, plansByDate, recordsByDate, daysInMonth, holidays, matchingsByClient, clientMapByName, activeTemplate, dailyPlanTemplatesData, monthlyActivities, vouchers, excludeWeekends]);

  const getSlotCategory = useCallback((programName: string) => {
    if (!programName) return '내부';
    const cleanName = programName.trim();
    if (cleanName.includes('송영')) return '송영';
    if (cleanName.includes('(협)')) return '협력';
    if (cleanName.includes('(외부)') || cleanName.includes('(외)')) return '외부';
    if (cleanName.includes('(내부)') || cleanName.includes('(내)')) return '내부';
    
    const matchedProgram = programs.find(p => p.subCategory.trim() === cleanName);
    if (matchedProgram) {
      if (matchedProgram.mainCategory === '외부' || matchedProgram.mainCategory === '직접제공_외부') return '외부';
      if (matchedProgram.mainCategory === '협력' || matchedProgram.mainCategory === '타기관(협력)') return '협력';
      if (matchedProgram.mainCategory === '송영') return '송영';
      return '내부'; // '내부', '기타' 등은 내부로 취급
    }
    return '내부';
  }, [programs]);

  const reportData = useMemo(() => computeReportData({
    daysInMonth, selectedClient, plansByDate, recordsByDate, holidays, activeTemplate,
    matching, assignedStaff, getSlotCategory, beneficiaries, dailyPlanTemplatesData,
    discrepancies, monthlyActivities, cityHoursSettings, currentMonth, excludeWeekends,
  }), [daysInMonth, selectedClient, plansByDate, recordsByDate, holidays, activeTemplate, matching, assignedStaff, getSlotCategory, beneficiaries, dailyPlanTemplatesData, discrepancies, monthlyActivities, cityHoursSettings, currentMonth, excludeWeekends]);
  return {
    activeClients,
    client,
    assignedStaff,
    assignedStaffName,
    discrepancies,
    reportData
  };
}
