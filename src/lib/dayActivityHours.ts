/**
 * 활동기록측 시간 집계 (순수 함수).
 *
 * 한 이용자의 하루 활동기록 시간 합계(시간 단위)를 계산한다.
 * - 계획틀(template)의 각 명명 슬롯에 대해: 기록 > 개인계획 > 반계획 > 슬롯 기본값 순으로 시간을 해석해 합산
 * - 계획틀 슬롯에 잡히지 않은 추가 기록(삽입/분할 조각)도 가산 (단, 이미 합산한 기록·hidden·'기타'는 제외)
 */
import { calculateDurationHours } from '../hooks/monthlyActivityReport/utils';
import { getRecordDurationHours, type SlotTimes } from './activityRecordTime';
import type { ActivityRecord } from '../types/activityRecord';
import type { ActivityPlan } from '../types/activityPlan';

export function computeDayActivityHours(
  clientId: string,
  group: string | undefined,
  dayRecords: ActivityRecord[],
  dayPlans: ActivityPlan[],
  template: SlotTimes[],
): number {
  let dailyTotal = 0;

  const consumedIds = new Set<string>();
  template.forEach(slotInfo => {
    const slot = slotInfo.name;
    const record = dayRecords.find(r => r.timeSlot === slot && r.beneficiaryId === clientId);
    const planRecord = dayPlans.find(p => p.timeSlot === slot && p.clientId === clientId);
    const groupPlan = dayPlans.find(p => p.timeSlot === slot && p.group === group && !p.clientId);

    if (record?.id) consumedIds.add(record.id);
    if (!record && !groupPlan && !planRecord) return;
    if (record?.status === 'hidden') return;

    const planStartTime = groupPlan?.startTime || planRecord?.startTime || slotInfo.startTime;
    const planEndTime = groupPlan?.endTime || planRecord?.endTime || slotInfo.endTime;

    const recStartTime = record?.startTime || planStartTime;
    const recEndTime = record?.endTime || planEndTime;

    dailyTotal += calculateDurationHours(recStartTime, recEndTime);
  });

  // 템플릿 슬롯에 잡히지 않은 추가 기록(삽입/분할 조각)도 활동 시간에 가산
  dayRecords.forEach(r => {
    if (r.beneficiaryId !== clientId || r.status === 'hidden' || r.timeSlot === '기타') return;
    if (r.id && consumedIds.has(r.id)) return;
    dailyTotal += getRecordDurationHours(r, template);
  });

  return dailyTotal;
}
