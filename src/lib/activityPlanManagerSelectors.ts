/**
 * activityPlanManagerSelectors — 활동계획 관리 화면(useActivityPlanManager)의 순수 로직.
 *
 * React 상태·Firestore 를 만지지 않는다. 훅 안 인라인 로직을 동작 그대로 옮긴 것이다(테스트로 고정).
 * 필터 칩 토글은 활동기록 화면과 같은 규칙이라 activityRecordManagerSelectors.nextFilterTypes 를 쓴다.
 */
import { format } from 'date-fns';
import { getSlotsForDate, type DailyPlanTemplate } from '../types/dailyPlanTemplate';
import type { ActivityPlan, ActivityPlanFormData, TimeSlot } from '../types/activityPlan';
import type { BeneficiaryMonthlyActivity } from '../types/beneficiaryMonthlyActivity';
import type { ClassMatching } from '../types/classMatching';

/** 반 계획 모달의 임의 슬롯 행 (ActivityPlanGroupModal 의 GroupCustomSlot 과 같은 모양) */
export interface GroupCustomSlotRow {
  id: string;
  name: string;
  startTime: string;
  endTime: string;
  program: string;
}

/** 반 계획 모달 입력값 — 계획틀 id → 슬롯 이름 → 프로그램명 */
export type GroupFormData = Record<string, Record<string, string>>;

type MatchingRef = Pick<ClassMatching, 'group' | 'beneficiaryId'>;
type ActivityRef = Pick<BeneficiaryMonthlyActivity, 'beneficiaryId' | 'dailyPlanTemplateId'>;

/** 그 달에 해당 하루 계획틀이 지정된 매칭만 (당사자별 월 활동의 dailyPlanTemplateId 기준) */
export function filterMatchingsByTemplate<T extends MatchingRef>(
  matchings: readonly T[],
  activities: readonly ActivityRef[],
  templateId: string,
): T[] {
  return matchings.filter(m => activities.find(a => a.beneficiaryId === m.beneficiaryId)?.dailyPlanTemplateId === templateId);
}

/** 반 매칭에서 반 이름 고유 목록 (빈 이름 제외, 기본 정렬) */
export function uniqueMatchingGroups(matchings: readonly Pick<ClassMatching, 'group'>[]): string[] {
  return Array.from(new Set(matchings.map(m => m.group).filter(Boolean))).sort();
}

/** 계획에 쓰인 프로그램 중 분류표에 없는 이름 (중복 제거, 처음 나온 순서) */
export function findNewProgramNames(
  plans: readonly Pick<ActivityPlanFormData, 'program'>[],
  knownProgramNames: ReadonlySet<string>,
): string[] {
  const used = Array.from(new Set(plans.map(p => p.program).filter((p): p is string => !!p)));
  return used.filter(p => !knownProgramNames.has(p));
}

/** 그 날짜 계획만 (date 는 'yyyy-MM-dd' 비교) */
export function plansForDay<T extends Pick<ActivityPlan, 'date'>>(plans: readonly T[], date: Date): T[] {
  const dateStr = format(date, 'yyyy-MM-dd');
  return plans.filter(p => p.date === dateStr);
}

/** 담당 직원 이름 — uid 없으면 '직원 미지정', 못 찾으면 '알수없음' */
export function findStaffName(employees: readonly { id?: string; uid?: string; name: string }[], uid?: string | null): string {
  if (!uid) return '직원 미지정';
  const emp = employees.find(e => (e.id || e.uid) === uid);
  return emp ? emp.name : '알수없음';
}

/**
 * 날짜 부분 재조회 결과 병합 — 해당 날짜의 기존 계획을 버리고 새로 받은 계획으로 대체한다.
 * (다른 날짜 계획은 순서 그대로, 새 계획은 뒤에 붙는다)
 */
export function mergeRefetchedDates<T extends Pick<ActivityPlan, 'date'>>(prev: readonly T[], dates: readonly string[], fresh: readonly T[]): T[] {
  return [...prev.filter(p => !dates.includes(p.date)), ...fresh];
}

/** 부분 재조회 대상 날짜 — 빈 값 제거·중복 제거 */
export function uniqueDates(dates: readonly (string | null | undefined)[]): string[] {
  return Array.from(new Set(dates.filter((d): d is string => !!d)));
}

interface GroupDayContext {
  date: Date;
  group: string;
  plans: readonly ActivityPlan[];
  classMatchings: readonly MatchingRef[];
  beneficiaryActivities: readonly ActivityRef[];
  templates: readonly DailyPlanTemplate[];
}

/**
 * 반 계획 모달을 열 때의 초기값.
 * - formData: 반 구성원이 쓰는 계획틀별로, 그 날 슬롯에 저장된 프로그램(구성원 첫 명 기준)
 * - customSlots: 계획틀 밖 시간대에 이미 저장된 계획 → 임의 슬롯으로 시드
 *   (저장이 날짜+반 전체를 교체하므로, 시드하지 않으면 저장 시 사라진다)
 */
export function buildGroupModalInit(
  ctx: GroupDayContext,
  genId: () => string,
): { formData: GroupFormData; customSlots: Record<string, GroupCustomSlotRow[]> } {
  const dateStr = format(ctx.date, 'yyyy-MM-dd');
  const dayPlans = ctx.plans.filter(p => p.date === dateStr && p.group === ctx.group);
  const groupMembers = ctx.classMatchings.filter(m => m.group === ctx.group);
  const usedTemplateIds = new Set<string>();
  groupMembers.forEach(m => {
    const act = ctx.beneficiaryActivities.find(a => a.beneficiaryId === m.beneficiaryId);
    if (act?.dailyPlanTemplateId) usedTemplateIds.add(act.dailyPlanTemplateId);
  });

  const formData: GroupFormData = {};
  const customSlots: Record<string, GroupCustomSlotRow[]> = {};
  usedTemplateIds.forEach(tmplId => {
    const tmpl = ctx.templates.find(t => t.id === tmplId);
    if (!tmpl) return;
    const firstBenId = filterMatchingsByTemplate(groupMembers, ctx.beneficiaryActivities, tmplId)[0]?.beneficiaryId;
    const slots = getSlotsForDate(tmpl, ctx.date);
    const slotNames = new Set(slots.map(s => s.name));
    formData[tmplId] = {};
    slots.forEach(slot => {
      const p = dayPlans.find(x => x.timeSlot === slot.name && x.beneficiaryId === firstBenId);
      formData[tmplId][slot.name] = p?.program || '';
    });
    customSlots[tmplId] = dayPlans
      .filter(x => x.beneficiaryId === firstBenId && x.timeSlot && !slotNames.has(x.timeSlot) && (x.program || x.planTitle))
      .map(x => ({
        id: genId(),
        name: x.timeSlot as string,
        startTime: x.startTime || '',
        endTime: x.endTime || '',
        program: x.program || x.planTitle || '',
      }));
  });
  return { formData, customSlots };
}

/**
 * 반 계획 모달 입력 → 저장할 계획 목록.
 * 계획틀 슬롯은 템플릿을 쓰는 구성원마다 1건(프로그램 공백이면 제외),
 * 임의 슬롯은 이름·프로그램·시작·종료가 모두 있어야 자체 시간을 가진 계획이 된다.
 */
export function buildGroupPlans(
  ctx: Omit<GroupDayContext, 'plans'>,
  formData: GroupFormData,
  customSlots: Record<string, readonly Omit<GroupCustomSlotRow, 'id'>[]>,
): ActivityPlanFormData[] {
  const dateStr = format(ctx.date, 'yyyy-MM-dd');
  const group = ctx.group;
  const groupMembers = ctx.classMatchings.filter(m => m.group === group);
  const newPlans: ActivityPlanFormData[] = [];

  Object.entries(formData).forEach(([tmplId, slotMap]) => {
    const tmpl = ctx.templates.find(t => t.id === tmplId);
    if (!tmpl) return;
    const members = filterMatchingsByTemplate(groupMembers, ctx.beneficiaryActivities, tmplId);
    const slots = getSlotsForDate(tmpl, dateStr);
    members.forEach(m => {
      slots.forEach(slot => {
        const program = slotMap[slot.name];
        if (program && program.trim()) {
          newPlans.push({ date: dateStr, group, beneficiaryId: m.beneficiaryId, timeSlot: slot.name as TimeSlot, program: program.trim() });
        }
      });
    });
  });

  Object.entries(customSlots).forEach(([tmplId, customs]) => {
    const tmpl = ctx.templates.find(t => t.id === tmplId);
    if (!tmpl) return;
    const members = filterMatchingsByTemplate(groupMembers, ctx.beneficiaryActivities, tmplId);
    members.forEach(m => {
      customs.forEach(cs => {
        const name = cs.name.trim();
        const program = cs.program.trim();
        if (name && program && cs.startTime && cs.endTime) {
          newPlans.push({
            date: dateStr, group, beneficiaryId: m.beneficiaryId,
            timeSlot: name as TimeSlot, program,
            startTime: cs.startTime, endTime: cs.endTime,
          });
        }
      });
    });
  });

  return newPlans;
}

/** 단건 계획 모달 기본값/수정 시 폼 값 */
export function planToFormData(plan: Pick<ActivityPlan, 'date' | 'activityType' | 'startTime' | 'endTime' | 'beneficiaryId' | 'staffUid' | 'group' | 'program' | 'timeSlot'>): Partial<ActivityPlanFormData> {
  return {
    date: plan.date,
    activityType: plan.activityType || '신체활동지원',
    startTime: plan.startTime || '09:00',
    endTime: plan.endTime || '12:00',
    beneficiaryId: plan.beneficiaryId || '',
    staffUid: plan.staffUid || '',
    group: plan.group || '',
    program: plan.program || '',
    timeSlot: plan.timeSlot || '오전',
  };
}

/**
 * 단건 계획 저장 데이터 — 계획 종류에 맞지 않는 필드를 지운다.
 * 1:1 은 반·프로그램·시간대를, 반(group) 계획은 시작·종료·활동유형을 저장하지 않는다.
 */
export function stripFieldsForPlanType(formData: Partial<ActivityPlanFormData>, planType: '1:1' | 'group'): ActivityPlanFormData {
  const data = { ...formData } as ActivityPlanFormData;
  if (planType === '1:1') {
    delete data.group; delete data.program; delete data.timeSlot;
  } else {
    delete data.startTime; delete data.endTime; delete data.activityType;
  }
  return data;
}

/** 공통 일정 입력의 신규 프로그램 판별용 가상 계획 (프로그램명만 의미 있음) */
export function commonInputProbePlan(dateStr: string, program: string): ActivityPlanFormData {
  return {
    date: dateStr,
    program: program || '',
    group: null,
    dailyPlanTemplateLabel: null,
    programId: null,
    timeSlot: null,
    staffUid: null,
    beneficiaryId: null,
    startTime: null,
    endTime: null,
    activityType: null,
    clientId: null,
    clientName: null,
    status: 'planned',
    programCategory: null,
    substituteStaffUid: null,
    substituteStaffName: null,
    recordDetail: null,
    note: null,
    planTitle: null,
  };
}
