/**
 * commonProgramInsert — 공통 프로그램(일정 삽입)의 순수 계획 로직.
 *
 * 한 구성원의 그 날 "실효 일정"을 기록(record)+계획(plan) 슬롯으로 구성하고,
 * 삽입 시간 창[winStart, winEnd]과 겹치는 블록을 쪼개 {creates, updates, deletes} 계획을 만든다.
 * Firestore 를 직접 호출하지 않으며 React 상태도 만지지 않는다(순수 함수) — 호출 측이 결과를 실행한다.
 *
 * useActivityRecordManager 의 인라인 closure(resolveMemberSlots/planMemberInsert)를 분리한 것으로
 * 동작은 동일하다.
 */
import { getSlotsForDate, type DailyPlanTemplate } from '../types/dailyPlanTemplate';
import { getRecordTimeRange } from './activityRecordTime';
import { overlapsWindow, windowRemainders, type RecordPiece } from './activityRecordSplit';
import type { ActivityPlan } from '../types/activityPlan';
import type { ActivityRecord } from '../types/activityRecord';
import type { BeneficiaryMonthlyActivity } from '../types/beneficiaryMonthlyActivity';

/** 슬롯의 최소 형태(이름/시작/종료) — 계획틀 슬롯과 조직 폴백 템플릿 공통 */
export type TemplateSlot = { name: string; startTime: string; endTime: string };

/** planCommonProgramInsert 계산에 필요한 그 달의 데이터 묶음 */
export interface MemberInsertData {
  records: ActivityRecord[];
  plans: ActivityPlan[];
  monthlyActivities: BeneficiaryMonthlyActivity[];
  dailyPlanTemplatesData: DailyPlanTemplate[];
  /** 구성원별 계획틀이 없을 때 쓰는 조직 기본 템플릿 (orgSettings.dailyPlanTemplate ?? []) */
  fallbackTemplate: TemplateSlot[];
}

export interface MemberInsertParams {
  beneficiaryId: string;
  group: string;
  date: string;
  winStart: string;
  winEnd: string;
  program: string;
}

export interface MemberInsertPlan {
  /** 'create' = 겹침 없이 새로 삽입, 'split' = 겹친 블록을 쪼개 삽입 */
  kind: 'create' | 'split';
  creates: RecordPiece[];
  updates: { id: string; piece: RecordPiece }[];
  deletes: string[];
  overlapCount: number;
}

/** 구성원의 그 날 계획틀 슬롯 해석 (시간 폴백용). 구성원 지정 틀 → 첫 번째 틀 → 조직 기본 순. */
export function resolveMemberSlots(
  beneficiaryId: string,
  date: string,
  data: Pick<MemberInsertData, 'monthlyActivities' | 'dailyPlanTemplatesData' | 'fallbackTemplate'>,
): TemplateSlot[] {
  const { monthlyActivities, dailyPlanTemplatesData, fallbackTemplate } = data;
  const tmplId = monthlyActivities.find(a => a.beneficiaryId === beneficiaryId)?.dailyPlanTemplateId;
  const tmpl = tmplId ? dailyPlanTemplatesData.find(t => t.id === tmplId) : undefined;
  const resolved = tmpl ?? dailyPlanTemplatesData[0];
  return resolved ? getSlotsForDate(resolved, date) : fallbackTemplate;
}

/**
 * 한 구성원에 대한 일정 삽입/분할 계획 (firestore 미실행, 순수 계산).
 *
 * - 단일 삽입 블록 [winStart, winEnd] = 프로그램 P (1건만 생성)
 * - 겹친 블록의 비겹침 잔여(앞/뒤)는 원 프로그램 유지:
 *   · 기록 블록 → 잔여로 update(첫 잔여)/create(나머지), 완전 포함이면 delete(삽입이 대체)
 *   · 계획 블록 → 잔여를 기록으로 생성(materialize)
 */
export function planCommonProgramInsert(
  params: MemberInsertParams,
  data: MemberInsertData,
): MemberInsertPlan {
  const { beneficiaryId, group, date, winStart, winEnd, program } = params;
  const { records, plans } = data;
  const slots = resolveMemberSlots(beneficiaryId, date, data);
  const memberRecords = records.filter(r =>
    r.date === date && r.beneficiaryId === beneficiaryId && r.status !== 'hidden' && r.timeSlot !== '기타'
  );
  const recordSlotNames = new Set(memberRecords.map(r => r.timeSlot).filter(Boolean));

  type Block =
    | { kind: 'record'; id: string; timeSlot: string; program: string; start: string; end: string }
    | { kind: 'plan'; timeSlot: string; program: string; start: string; end: string };
  const blocks: Block[] = [];

  for (const r of memberRecords) {
    const { start, end } = getRecordTimeRange(r, slots);
    if (!start || !end) continue;
    blocks.push({ kind: 'record', id: r.id, timeSlot: r.timeSlot || '', program: r.programCategory || '', start, end });
  }
  // 기록이 없는 계획틀 슬롯 → 계획 블록 (화면에 표시되는 계획 일정)
  for (const s of slots) {
    if (!s.name || recordSlotNames.has(s.name)) continue;
    const indiv = plans.find(p => p.date === date && p.timeSlot === s.name && p.clientId === beneficiaryId);
    const grp = plans.find(p => p.date === date && p.timeSlot === s.name && p.group === group && !p.clientId);
    const prog = indiv?.program || indiv?.planTitle || grp?.program || grp?.planTitle || '';
    const start = indiv?.startTime || grp?.startTime || s.startTime;
    const end = indiv?.endTime || grp?.endTime || s.endTime;
    if (!start || !end) continue;
    blocks.push({ kind: 'plan', timeSlot: s.name, program: prog, start, end });
  }

  const overlapping = blocks.filter(b => overlapsWindow({ start: b.start, end: b.end }, winStart, winEnd));

  const creates: RecordPiece[] = [];
  const updates: { id: string; piece: RecordPiece }[] = [];
  const deletes: string[] = [];

  // 단일 삽입 블록 (항상 1건)
  creates.push({ timeSlot: program, startTime: winStart, endTime: winEnd, programCategory: program });

  for (const b of overlapping) {
    const remainders = windowRemainders({ start: b.start, end: b.end }, winStart, winEnd);

    if (b.kind === 'record') {
      if (remainders.length === 0) {
        deletes.push(b.id); // 창에 완전 포함 → 삽입이 대체
      } else {
        const [first, ...rest] = remainders;
        updates.push({ id: b.id, piece: { timeSlot: b.timeSlot, startTime: first.startTime, endTime: first.endTime, programCategory: b.program } });
        rest.forEach(rm => creates.push({ timeSlot: b.timeSlot, startTime: rm.startTime, endTime: rm.endTime, programCategory: b.program }));
      }
    } else {
      // 계획 블록: 잔여를 기록으로 생성 (중간은 삽입 블록이 대체)
      remainders.forEach(rm => creates.push({ timeSlot: b.timeSlot, startTime: rm.startTime, endTime: rm.endTime, programCategory: b.program }));
    }
  }

  return { kind: overlapping.length === 0 ? 'create' : 'split', creates, updates, deletes, overlapCount: overlapping.length };
}
