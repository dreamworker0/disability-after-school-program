/**
 * 일별 행 생성 로직 — computeReportData 내부 filteredDays.map 루프를 분리한 모듈.
 * 계획/기록 슬롯 파싱, 카테고리별 시간 집계, 결석·공휴일 처리, 추가 기록 가산을 담당한다.
 */
import { format } from 'date-fns';
import { ko } from 'date-fns/locale';
import { calculateDurationHours, mergeContiguousByProgram, type FlatSlot, type SlotCategory } from './utils';
import { getRecordTimeRange } from '../../lib/activityRecordTime';
import type { ActivityPlan } from '../../types/activityPlan';
import type { ActivityRecord } from '../../types/activityRecord';
import type { ClassMatching } from '../../types/classMatching';
import type { BeneficiaryMonthlyActivity } from '../../types/beneficiaryMonthlyActivity';
import { getSlotsForDate, type DailyPlanTemplate } from '../../types/dailyPlanTemplate';
import { isAutoUnusedNote } from '../../lib/timeIntervalMerge';
import type { DiscrepanciesByClient } from './types';

type TemplateSlot = { name: string; startTime: string; endTime: string };

export interface DailyRowContext {
  day: Date;
  selectedClient: string;
  plansByDate: Map<string, ActivityPlan[]>;
  recordsByDate: Map<string, ActivityRecord[]>;
  holidays: Record<string, string>;
  activeTemplate: TemplateSlot[];
  matching: ClassMatching | undefined;
  providerName: string;
  getSlotCategory: (programName: string) => string;
  dailyPlanTemplatesData?: DailyPlanTemplate[];
  monthlyActivities: BeneficiaryMonthlyActivity[];
  discrepancies: DiscrepanciesByClient;
}

export interface DailyRow {
  hasIssue?: boolean;
  date: Date;
  dayStr: string;
  dayOfWeek: string;
  provider: string;
  planText: string;
  recordText: string;
  noteText: string;
  dailyInternal: number;
  dailyExternal: number;
  dailyCoop: number;
  dailyTrans: number;
  flatPlanSlots: FlatSlot[];
  flatRecordSlots: FlatSlot[];
}

export interface DailyRowAccumulators {
  tPlanned: number;
  tInternal: number;
  tExternal: number;
  tCoop: number;
  tTrans: number;
}

/** 한 날짜에 대한 보고서 행을 생성한다. */
export function computeDailyRow(ctx: DailyRowContext): { row: DailyRow; accumulators: DailyRowAccumulators } {
  const {
    day, selectedClient, plansByDate, recordsByDate, holidays, activeTemplate,
    matching, providerName, getSlotCategory, dailyPlanTemplatesData,
    monthlyActivities, discrepancies,
  } = ctx;

  const dateStr = format(day, 'yyyy-MM-dd');
  const dayPlans = plansByDate.get(dateStr) || [];
  const dayRecords = recordsByDate.get(dateStr) || [];

  // 명시적 결석(직원이 결석 등록) — timeSlot 없는 일 단위 기록.
  // 결석이어도 계획(planText)은 유지하되, 기록(recordText)과 시간은 0으로 처리한다.
  const absentRecord = dayRecords.find(r => r.beneficiaryId === selectedClient && r.status === 'absent');
  const isAbsent = !!absentRecord;

  const holidayName = holidays[dateStr];
  const hasRealRecord = dayRecords.some(r => r.beneficiaryId === selectedClient && r.status === 'completed') ||
                        dayPlans.some(p => p.clientId === selectedClient && (p.status === 'completed' || p.note));

  if (holidayName && !hasRealRecord) {
    return {
      row: {
        date: day,
        dayStr: format(day, 'd'),
        dayOfWeek: format(day, 'EEE', { locale: ko }),
        provider: providerName,
        planText: '',
        recordText: '',
        noteText: `(결)${holidayName}`,
        dailyInternal: 0,
        dailyExternal: 0,
        dailyCoop: 0,
        dailyTrans: 0,
        flatPlanSlots: [] as FlatSlot[],
        flatRecordSlots: [] as FlatSlot[],
      },
      accumulators: { tPlanned: 0, tInternal: 0, tExternal: 0, tCoop: 0, tTrans: 0 },
    };
  }

  let clientTemplate = activeTemplate;
  const selectedBeneficiaryActivity = monthlyActivities.find(m => m.beneficiaryId === selectedClient);
  if (selectedBeneficiaryActivity?.dailyPlanTemplateId && dailyPlanTemplatesData) {
    const customTemplate = dailyPlanTemplatesData.find(t => t.id === selectedBeneficiaryActivity.dailyPlanTemplateId);
    if (customTemplate && customTemplate.slots) {
      clientTemplate = getSlotsForDate(customTemplate, day);
    }
  }

  const sortedSlots = clientTemplate.map((slotInfo) => {
    const slot = slotInfo.name;
    const record = dayRecords.find(r => r.timeSlot === slot && r.beneficiaryId === selectedClient);
    const planRecord = dayPlans.find(p => p.timeSlot === slot && p.clientId === selectedClient);
    const groupPlan = dayPlans.find(p => p.timeSlot === slot && p.group === matching?.group && !p.clientId);
    return { slot, slotInfo, record, planRecord, groupPlan };
  }).filter(s => s.record || s.planRecord || s.groupPlan);

  const dailyNoteRecord = dayRecords.find(r => r.timeSlot === '기타' && r.beneficiaryId === selectedClient);
  // 일일(기타) 대체인력 = 등록 직원명 + 미등록 담당자명(퇴사자 등)을 합산
  const dailyNoteSub = [dailyNoteRecord?.substituteStaffName, dailyNoteRecord?.substituteStaffNameOverride]
    .filter(Boolean).join(', ') || undefined;
  // 자동 생성됐던 '시간별 미이용' 문구는 출력하지 않는다 — 수기로 적은 특이사항만 표시.
  let noteText = dailyNoteRecord?.activityNote || '';
  if (isAutoUnusedNote(noteText)) noteText = '';

  if (dailyNoteRecord?.specialNote) {
    noteText = `[${dailyNoteRecord.specialNote}] ${noteText}`.trim();
  }
  const hasNote = !!noteText;

  const planTexts: string[] = [];
  let recordTexts: string[] = [];

  let dailyInternal = 0;
  let dailyExternal = 0;
  let dailyCoop = 0;
  let dailyTrans = 0;
  let dailyPlannedTime = 0;

  let planInternal = 0;
  let planExternal = 0;
  let planCoop = 0;
  let planTrans = 0;

  const dayFlatPlanSlots: FlatSlot[] = [];
  const dayFlatRecordSlots: FlatSlot[] = [];

  sortedSlots.forEach(({ slotInfo, record, planRecord, groupPlan }) => {
    const planStartTime = groupPlan?.startTime || planRecord?.startTime || slotInfo.startTime;
    const planEndTime = groupPlan?.endTime || planRecord?.endTime || slotInfo.endTime;
    // 개별(1:1) 계획은 program 에, 구버전은 planTitle 에 프로그램명을 담는다 — 둘 다 인정.
    const planProgram = groupPlan?.program || groupPlan?.planTitle || planRecord?.program || planRecord?.planTitle || '';

    const planTimeStr = (planStartTime && planEndTime) ? `${planStartTime}~${planEndTime}` : '';
    const planHours = calculateDurationHours(planStartTime, planEndTime);

    if (planTimeStr && planProgram) {
      planTexts.push(`${planTimeStr} ${planProgram}`);
      dailyPlannedTime += planHours;

      const cat = getSlotCategory(planProgram) as SlotCategory;
      if (cat === '송영') planTrans += planHours;
      else if (cat === '외부') planExternal += planHours;
      else if (cat === '협력') planCoop += planHours;
      else if (cat === '내부') planInternal += planHours;

      dayFlatPlanSlots.push({
        date: dateStr,
        dayStr: format(day, 'd'),
        dayOfWeek: format(day, 'EEE', { locale: ko }),
        provider: providerName,
        startTime: planStartTime,
        endTime: planEndTime,
        category: cat,
        program: planProgram,
        hours: planHours,
      });
    }

    if (record?.status === 'hidden') return;

    const recStartTime = record?.startTime || planStartTime;
    const recEndTime = record?.endTime || planEndTime;
    const recProgram = record?.programCategory || planProgram;

    const recTimeStr = (recStartTime && recEndTime) ? `${recStartTime}~${recEndTime}` : '';
    const recHours = calculateDurationHours(recStartTime, recEndTime);

    if (recTimeStr && recProgram) {
      recordTexts.push(`${recTimeStr} ${recProgram}`);

      const cat = getSlotCategory(recProgram) as SlotCategory;
      if (cat === '송영') dailyTrans += recHours;
      else if (cat === '외부') dailyExternal += recHours;
      else if (cat === '협력') dailyCoop += recHours;
      else if (cat === '내부') dailyInternal += recHours;

      dayFlatRecordSlots.push({
        date: dateStr,
        dayStr: format(day, 'd'),
        dayOfWeek: format(day, 'EEE', { locale: ko }),
        provider: record?.substituteStaffName || dailyNoteSub || providerName,
        startTime: recStartTime,
        endTime: recEndTime,
        category: cat,
        program: recProgram,
        hours: recHours,
      });
    }
  });

  // 템플릿 슬롯에 잡히지 않은 추가 기록(삽입/분할 조각)을 기록 측에 가산
  const consumedRecordIds = new Set(sortedSlots.map(s => s.record?.id).filter(Boolean) as string[]);
  const extraRecords = dayRecords.filter(r =>
    r.beneficiaryId === selectedClient && r.status !== 'hidden' && r.timeSlot !== '기타'
    && r.id && !consumedRecordIds.has(r.id)
  );
  extraRecords.forEach(r => {
    const { start, end } = getRecordTimeRange(r, clientTemplate);
    const program = r.programCategory || '';
    const hrs = calculateDurationHours(start, end);
    if (!start || !end || !program || hrs <= 0) return;
    recordTexts.push(`${start}~${end} ${program}`);
    const cat = getSlotCategory(program) as SlotCategory;
    if (cat === '송영') dailyTrans += hrs;
    else if (cat === '외부') dailyExternal += hrs;
    else if (cat === '협력') dailyCoop += hrs;
    else if (cat === '내부') dailyInternal += hrs;
    dayFlatRecordSlots.push({
      date: dateStr,
      dayStr: format(day, 'd'),
      dayOfWeek: format(day, 'EEE', { locale: ko }),
      provider: r.substituteStaffName || dailyNoteSub || providerName,
      startTime: start,
      endTime: end,
      category: cat,
      program,
      hours: hrs,
    });
  });

  // 템플릿 밖 슬롯에 입력된 계획(계획틀 없는 요일의 ad-hoc 계획)을 계획 측에 가산·표시.
  // 기록 측은 위 extraRecords가 처리하므로, 같은 날 계획·기록이 각 칸에 모두 나타난다.
  const templateSlotNames = new Set(clientTemplate.map(s => s.name));
  const consumedPlanKeys = new Set(sortedSlots.map(s => (s.groupPlan?.id || s.planRecord?.id)).filter(Boolean) as string[]);
  const extraPlans = dayPlans.filter(p => {
    if (!p.timeSlot || templateSlotNames.has(p.timeSlot)) return false;
    if (p.id && consumedPlanKeys.has(p.id)) return false;
    const isClientPlan = p.clientId === selectedClient || (p.group === matching?.group && !p.clientId);
    return isClientPlan && !!(p.program || p.planTitle);
  });
  extraPlans.forEach(p => {
    const program = p.program || p.planTitle || '';
    const start = p.startTime || '';
    const end = p.endTime || '';
    const hrs = calculateDurationHours(start, end);
    if (!start || !end || !program || hrs <= 0) return;
    planTexts.push(`${start}~${end} ${program}`);
    dailyPlannedTime += hrs;
    const cat = getSlotCategory(program) as SlotCategory;
    if (cat === '송영') planTrans += hrs;
    else if (cat === '외부') planExternal += hrs;
    else if (cat === '협력') planCoop += hrs;
    else if (cat === '내부') planInternal += hrs;
    dayFlatPlanSlots.push({
      date: dateStr,
      dayStr: format(day, 'd'),
      dayOfWeek: format(day, 'EEE', { locale: ko }),
      provider: providerName,
      startTime: start,
      endTime: end,
      category: cat,
      program,
      hours: hrs,
    });
  });

  const hasCustomRecord = dayRecords.some(r => r.beneficiaryId === selectedClient && (r.status === 'completed' || r.status === 'hidden'));

  if (!hasNote && !hasCustomRecord) {
    recordTexts = [...planTexts];
    dailyInternal = planInternal;
    dailyExternal = planExternal;
    dailyCoop = planCoop;
    dailyTrans = planTrans;
    dayFlatRecordSlots.length = 0;
    dayFlatRecordSlots.push(...dayFlatPlanSlots);
  }

  // 기록 텍스트를 시작 시간순으로 정렬
  recordTexts.sort((a, b) => a.slice(0, 5).localeCompare(b.slice(0, 5)));

  // 결석인 날: 계획은 유지하되 기록 텍스트와 시간은 0으로 처리
  if (isAbsent) {
    recordTexts = [];
    dailyInternal = 0;
    dailyExternal = 0;
    dailyCoop = 0;
    dailyTrans = 0;
    dayFlatRecordSlots.length = 0;
    noteText = `(결) ${absentRecord.specialNote || '결석'}`;
  }

  const clientStats = discrepancies[selectedClient];
  const hasIssue = clientStats ? clientStats.issueDates.includes(dateStr) : false;

  return {
    row: {
      hasIssue,
      date: day,
      dayStr: format(day, 'd'),
      dayOfWeek: format(day, 'EEE', { locale: ko }),
      provider: dailyNoteSub || providerName,
      planText: mergeContiguousByProgram(planTexts).join('\n'),
      recordText: mergeContiguousByProgram(recordTexts).join('\n'),
      noteText: noteText,
      dailyInternal,
      dailyExternal,
      dailyCoop,
      dailyTrans,
      flatPlanSlots: dayFlatPlanSlots,
      flatRecordSlots: dayFlatRecordSlots,
    },
    accumulators: {
      tPlanned: dailyPlannedTime,
      tInternal: dailyInternal,
      tExternal: dailyExternal,
      tCoop: dailyCoop,
      tTrans: dailyTrans,
    },
  };
}
