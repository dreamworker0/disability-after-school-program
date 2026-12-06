/**
 * 활동기록 업로드 양식의 이용자별 슬롯 결정 로직 (순수 함수)
 *
 * 행 생성 기준 (우선순위):
 *  1. 그 이용자의 해당 월 하루틀(월간활동에 연결된 계획틀, 없으면 기관 기본틀) 슬롯
 *  2. 그날 활동계획(개인 계획 + 반(그룹) 공통 계획)이 있으면 프로그램명을 미리 채우고,
 *     하루틀에 없는 계획 슬롯(삽입 일정 등)은 행으로 추가
 *  3. 하루틀·계획이 모두 없으면 null 반환 → 호출 측 기본 시간대로 폴백
 */
import { getSlotsForDate } from '../../types/dailyPlanTemplate';
import type { DailyPlanTemplate, DailyPlanTemplateSlot } from '../../types/dailyPlanTemplate';
import type { ActivityPlan } from '../../types/activityPlan';
import type { ClassMatching } from '../../types/classMatching';
import type { BeneficiaryMonthlyActivity } from '../../types/beneficiaryMonthlyActivity';
import type { TemplateSlotRow } from './activityRecord';

/** 표준 슬롯 표시 순서 (하루틀에 없는 계획 슬롯 정렬용) */
const DEFAULT_SLOT_ORDER = ['오전송영', '오전', '점심', '오후1', '오후2', '오후송영'];

/** 'YYYY-MM' 한 달치의 슬롯 결정 원천 데이터 */
export interface MonthSlotData {
  plans: ActivityPlan[];
  classMatchings: ClassMatching[];
  monthlyActivities: BeneficiaryMonthlyActivity[];
}

export interface BuildSlotResolverOptions {
  /** 양식의 beneficiaries(이름 배열)와 같은 순서의 이용자 ID 목록 */
  beneficiaryIds: string[];
  /** 'YYYY-MM' → 그 달의 계획/반편성/월간활동 */
  monthData: Map<string, MonthSlotData>;
  /** 기관의 하루 계획틀 목록 */
  templates: DailyPlanTemplate[];
  /** 기관 기본 하루틀 (개인 하루틀이 없을 때 사용) */
  orgDefaultSlots?: DailyPlanTemplateSlot[];
}

const slotSortKey = (name: string) => {
  const i = DEFAULT_SLOT_ORDER.indexOf(name);
  return i === -1 ? DEFAULT_SLOT_ORDER.length : i;
};

/**
 * (이용자 인덱스, 'YYYY-MM-DD') → 그날 생성할 슬롯 행 목록을 돌려주는 resolver를 만든다.
 * null 반환은 "계획·하루틀 정보 없음 → 기본 시간대로 폴백"을 뜻한다.
 */
export function buildSlotResolver({
  beneficiaryIds,
  monthData,
  templates,
  orgDefaultSlots,
}: BuildSlotResolverOptions): (beneficiaryIndex: number, dateYMD: string) => TemplateSlotRow[] | null {
  const templatesById = new Map(templates.map(t => [t.id, t]));

  // 월별 사전 인덱싱 (이용자→반, 이용자→하루틀, 날짜→계획)
  const indexed = new Map<string, {
    groupByClient: Map<string, string>;
    templateIdByClient: Map<string, string>;
    plansByDate: Map<string, ActivityPlan[]>;
  }>();
  for (const [ym, data] of monthData) {
    const groupByClient = new Map<string, string>();
    data.classMatchings.forEach(m => {
      if (m.beneficiaryId && m.group) groupByClient.set(m.beneficiaryId, m.group);
    });
    const templateIdByClient = new Map<string, string>();
    data.monthlyActivities.forEach(a => {
      if (a.beneficiaryId && a.dailyPlanTemplateId) templateIdByClient.set(a.beneficiaryId, a.dailyPlanTemplateId);
    });
    const plansByDate = new Map<string, ActivityPlan[]>();
    data.plans.forEach(p => {
      if (!p.date) return;
      const arr = plansByDate.get(p.date) || [];
      arr.push(p);
      plansByDate.set(p.date, arr);
    });
    indexed.set(ym, { groupByClient, templateIdByClient, plansByDate });
  }

  return (beneficiaryIndex, dateYMD) => {
    const benId = beneficiaryIds[beneficiaryIndex];
    const month = indexed.get(dateYMD.slice(0, 7));
    if (!benId || !month) return null;

    // 1) 그날 활동계획 → 슬롯별 프로그램명 (개인 계획 우선, 같은 슬롯은 첫 프로그램 유지)
    const group = month.groupByClient.get(benId);
    const programBySlot = new Map<string, string>();
    (month.plansByDate.get(dateYMD) ?? []).forEach(p => {
      if (!p.timeSlot) return;
      const mine = p.clientId === benId || (!p.clientId && !!p.group && p.group === group);
      if (!mine) return;
      const program = (p.program || p.planTitle || '').trim();
      if (!programBySlot.get(p.timeSlot)) programBySlot.set(p.timeSlot, program);
    });

    // 2) 하루틀 슬롯 (개인 하루틀 → 기관 기본틀)
    const templateId = month.templateIdByClient.get(benId);
    const template = templateId ? templatesById.get(templateId) : undefined;
    const templateSlots = template ? getSlotsForDate(template, dateYMD) : (orgDefaultSlots ?? []);
    const slotNames = templateSlots.map(s => s.name).filter(Boolean);

    // 3) 둘 다 없으면 기본 시간대 폴백
    if (slotNames.length === 0 && programBySlot.size === 0) return null;

    const rows: TemplateSlotRow[] = slotNames.map(name => ({
      slot: name,
      program: programBySlot.get(name) || undefined,
    }));
    // 하루틀에 없는 계획 슬롯(삽입 일정 등)도 행으로 추가
    const extras = [...programBySlot.keys()].filter(s => !slotNames.includes(s));
    extras.sort((a, b) => slotSortKey(a) - slotSortKey(b) || a.localeCompare(b, 'ko'));
    extras.forEach(s => rows.push({ slot: s, program: programBySlot.get(s) || undefined }));
    return rows;
  };
}
