import type { ActivityRecord } from '../../../types/activityRecord';
import type { ActivityPlan } from '../../../types/activityPlan';
import { calculateDurationHours } from '../../../hooks/monthlyActivityReport/utils';

export interface ActivityRecordMinutesParams {
  dynamicSlots: string[];
  hiddenSlots: string[];
  records: ActivityRecord[];
  plans: ActivityPlan[];
  selectedDate: string;
  selectedClient: string;
  clientGroup: string;
  getSlotDefaultTime: (slot: string) => { start: string; end: string };
}

const isValidTime = (t?: string | null) => !!t && t.trim().length > 2 && t.includes(':');

/**
 * 활동 기록 정보 패널에 "표시되는" 활동 시간 합계(분)를 계산한다.
 * ActivityRecordReadOnly 의 렌더 로직과 동일한 슬롯 fallback(record→plan→groupPlan→기본시간)
 * 및 추가 기록 가산 규칙을 그대로 따른다 — 둘이 어긋나면 화면 합계와 비교 박스가 불일치하므로
 * 이 함수와 ActivityRecordReadOnly 의 시간 계산을 항상 같이 수정해야 한다.
 *
 * 주의: 검수(computeDiscrepancies)의 activityHours 는 completed 기록만 합산하지만,
 * 이 패널은 화면에 보이는 합계(계획 fallback 포함)를 그대로 비교 대상으로 삼는다.
 */
export function computeActivityRecordMinutes(params: ActivityRecordMinutesParams): number {
  const { dynamicSlots, hiddenSlots, records, plans, selectedDate, selectedClient, clientGroup, getSlotDefaultTime } = params;

  let totalMins = 0;

  dynamicSlots.forEach((slot) => {
    if (hiddenSlots.includes(slot)) return;

    const record = records.find(r => r.date === selectedDate && r.timeSlot === slot && r.beneficiaryId === selectedClient);
    const plan = plans.find(p => p.date === selectedDate && p.timeSlot === slot && p.clientId === selectedClient);
    const groupPlan = plans.find(p => p.date === selectedDate && p.timeSlot === slot && p.group === clientGroup && !p.clientId);

    const defaultTime = getSlotDefaultTime(slot);
    const displayStartTime = isValidTime(record?.startTime) ? record?.startTime : (isValidTime(plan?.startTime) ? plan?.startTime : (isValidTime(groupPlan?.startTime) ? groupPlan?.startTime : defaultTime.start));
    const displayEndTime = isValidTime(record?.endTime) ? record?.endTime : (isValidTime(plan?.endTime) ? plan?.endTime : (isValidTime(groupPlan?.endTime) ? groupPlan?.endTime : defaultTime.end));

    totalMins += Math.round(calculateDurationHours(displayStartTime || '', displayEndTime || '') * 60);
  });

  // 슬롯에 매칭된 기록 id 수집 — hidden 슬롯도 포함해 ReadOnly 와 동일하게 추가 기록에서 제외한다.
  const consumed = new Set<string>();
  dynamicSlots.forEach(slot => {
    const rec = records.find(r => r.date === selectedDate && r.timeSlot === slot && r.beneficiaryId === selectedClient);
    if (rec?.id) consumed.add(rec.id);
  });

  // 추가 기록(삽입/분할 조각) — 템플릿 슬롯에 잡히지 않은 기록 가산.
  // timeSlot 없는 직원 모바일 '하루 활동 기록'(등하원/결석)은 슬롯 시간과 중복되므로 합계에서 제외한다.
  records
    .filter(r => r.date === selectedDate && r.beneficiaryId === selectedClient && r.status !== 'hidden' && !!r.timeSlot && r.timeSlot !== '기타' && !!r.id && !consumed.has(r.id))
    .forEach(record => {
      totalMins += Math.round(calculateDurationHours(record.startTime || '', record.endTime || '') * 60);
    });

  return totalMins;
}
