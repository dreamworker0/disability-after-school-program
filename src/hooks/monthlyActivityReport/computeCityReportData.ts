/**
 * 시비 적용 보고서 데이터 생성 로직 — computeReportData 내부 시비 분할 블록을 분리한 모듈.
 * 국비/시비 재원별 슬롯 배분, 카테고리×재원 합계 산출을 담당한다.
 */
import { format } from 'date-fns';
import { assignFundSources, type FlatSlot, type SlotCategory, type CitySplitSlot } from './utils';
import type { Beneficiary } from '../../types/beneficiary';
import type { BeneficiaryMonthlyActivity } from '../../types/beneficiaryMonthlyActivity';
import type { CityHoursSetting } from '../../types/cityHoursSetting';
import { getBeneficiaryHoursForMonth } from '../../lib/beneficiaryUtils';
import { DEFAULT_ALLOTTED_HOURS } from '../../schemas/beneficiary';
import type { DailyRow } from './computeDailyRow';

export interface CityReportData {
  rows: Array<{
    hasIssue: boolean;
    dayStr: string;
    dayOfWeek: string;
    provider: string;
    noteText: string;
    planSlots: CitySplitSlot[];
    recordSlots: CitySplitSlot[];
  }>;
  totals: Record<SlotCategory, { 합계: number; 국비: number; 시비: number }>;
  programTime: number;
  transTime: number;
  totalActivityTime: number;
  totalPlannedTime: number;
  allottedHours: number;
  cityHours: number;
  reducedHoursReason: string;
}

export interface CityReportContext {
  generatedRows: DailyRow[];
  selectedClient: string;
  beneficiaries: Beneficiary[];
  monthlyActivities: BeneficiaryMonthlyActivity[];
  cityHoursSettings: CityHoursSetting[];
  currentMonth: Date;
  tPlanned: number;
  reducedHoursReason: string;
}

/** 시비 적용 보고서 데이터를 생성한다. 시비 미적용이면 null을 반환한다. */
export function computeCityReportData(ctx: CityReportContext): CityReportData | null {
  const {
    generatedRows, selectedClient, beneficiaries, monthlyActivities,
    cityHoursSettings, currentMonth, tPlanned, reducedHoursReason,
  } = ctx;

  const selectedBeneficiary = beneficiaries.find(b => b.id === selectedClient);
  const ym = format(currentMonth, 'yyyy-MM');
  const capInfo = selectedBeneficiary
    ? getBeneficiaryHoursForMonth(selectedBeneficiary, ym)
    : { allottedHours: DEFAULT_ALLOTTED_HOURS, cityHours: null, cityGroupType: null, isActive: true };
  const nationalCap = capInfo.allottedHours;

  // 월별 '이번 달 시비 적용' 토글이 켜져 있으면, 기관 cityHoursSettings 이력에서
  // 현재 월에 적용되는 cityHours 값을 가져온다. 베네피셔리 고정 cityHours는 폴백.
  const currentMonthlyActivity = monthlyActivities.find(m => m.beneficiaryId === selectedClient);
  const cityToggleOn = !!currentMonthlyActivity?.cityHoursEnabled;
  const applicableCitySetting = cityHoursSettings
    .filter(s => s.effectiveFrom <= ym)
    .sort((a, b) => b.effectiveFrom.localeCompare(a.effectiveFrom))[0];
  const cityHours = cityToggleOn
    ? (applicableCitySetting?.cityHours ?? capInfo.cityHours)
    : undefined;

  if (cityHours == null || cityHours <= 0) {
    return null;
  }

  const allPlan: FlatSlot[] = [];
  const allRecord: FlatSlot[] = [];
  generatedRows.forEach(r => {
    if (r.flatPlanSlots) allPlan.push(...r.flatPlanSlots);
    if (r.flatRecordSlots) allRecord.push(...r.flatRecordSlots);
  });
  const splitPlan = assignFundSources(allPlan, nationalCap);
  const splitRecord = assignFundSources(allRecord, nationalCap);

  const cats: SlotCategory[] = ['내부', '외부', '협력', '송영'];
  const totals = cats.reduce((acc, c) => {
    acc[c] = { 합계: 0, 국비: 0, 시비: 0 };
    return acc;
  }, {} as Record<SlotCategory, { 합계: number; 국비: number; 시비: number }>);

  allRecord.forEach(s => {
    totals[s.category].합계 += s.hours;
  });
  splitRecord.forEach(daySlots => {
    daySlots.forEach(s => {
      if (s.fund === '국') totals[s.category].국비 += s.hours;
      else totals[s.category].시비 += s.hours;
    });
  });

  const cityRows = generatedRows.map(r => {
    const dateKey = r.date ? format(r.date, 'yyyy-MM-dd') : '';
    return {
      hasIssue: r.hasIssue ?? false,
      dayStr: r.dayStr || '',
      dayOfWeek: r.dayOfWeek || '',
      provider: r.provider || '',
      noteText: r.noteText || '',
      planSlots: splitPlan.get(dateKey) || [],
      recordSlots: splitRecord.get(dateKey) || [],
    };
  });

  const cityActivity = cats.reduce((s, c) => s + totals[c].합계, 0);
  return {
    rows: cityRows,
    totals,
    programTime: totals.내부.합계 + totals.외부.합계 + totals.협력.합계,
    transTime: totals.송영.합계,
    totalActivityTime: cityActivity,
    totalPlannedTime: tPlanned,
    allottedHours: nationalCap,
    cityHours,
    reducedHoursReason,
  };
}
