import { describe, it, expect } from 'vitest';
import { computeDayActivityHours } from '../../lib/dayActivityHours';
import type { ActivityRecord } from '../../types/activityRecord';
import type { ActivityPlan } from '../../types/activityPlan';
import type { SlotTimes } from '../../lib/activityRecordTime';

const CID = 'b1';
const rec = (o: Partial<ActivityRecord>): ActivityRecord => ({
  id: 'r', orgId: 'o', beneficiaryId: CID, beneficiaryName: '', date: '2026-06-15',
  timeSlot: null, startTime: null, endTime: null, programCategory: '', supportContent: '',
  paymentApproved: false, paymentModified: false, createdBy: '', createdAt: '', updatedAt: '',
  ...o,
}) as unknown as ActivityRecord;
const plan = (o: Partial<ActivityPlan>): ActivityPlan => ({ date: '2026-06-15', ...o }) as unknown as ActivityPlan;

const TEMPLATE: SlotTimes[] = [
  { name: '오전', startTime: '09:00', endTime: '12:00' },
  { name: '오후', startTime: '13:00', endTime: '15:00' },
];

describe('computeDayActivityHours', () => {
  it('기록의 실제 시간으로 슬롯별 시간을 합산한다', () => {
    const records = [
      rec({ id: 'r1', timeSlot: '오전', startTime: '09:00', endTime: '12:00', status: 'completed' }),
      rec({ id: 'r2', timeSlot: '오후', startTime: '13:00', endTime: '15:00', status: 'completed' }),
    ];
    expect(computeDayActivityHours(CID, 'A', records, [], TEMPLATE)).toBe(5); // 3 + 2
  });

  it('기록이 없고 반(group) 계획만 있으면 계획 시간을 쓴다', () => {
    const plans = [plan({ timeSlot: '오전', group: 'A', startTime: '09:00', endTime: '11:00' })];
    expect(computeDayActivityHours(CID, 'A', [], plans, TEMPLATE)).toBe(2);
  });

  it('기록이 계획보다 우선한다(시간 override)', () => {
    const records = [rec({ id: 'r1', timeSlot: '오전', startTime: '09:00', endTime: '10:00', status: 'completed' })];
    const plans = [plan({ timeSlot: '오전', group: 'A', startTime: '09:00', endTime: '12:00' })];
    expect(computeDayActivityHours(CID, 'A', records, plans, TEMPLATE)).toBe(1); // 기록 1시간
  });

  it('hidden 기록은 합산하지 않는다', () => {
    const records = [rec({ id: 'r1', timeSlot: '오전', startTime: '09:00', endTime: '12:00', status: 'hidden' })];
    expect(computeDayActivityHours(CID, 'A', records, [], TEMPLATE)).toBe(0);
  });

  it('계획틀에 없는 추가 기록(삽입 조각)도 가산한다', () => {
    const records = [
      rec({ id: 'r1', timeSlot: '오전', startTime: '09:00', endTime: '12:00', status: 'completed' }),
      rec({ id: 'r2', timeSlot: '특강', startTime: '15:00', endTime: '16:00', status: 'completed' }),
    ];
    expect(computeDayActivityHours(CID, 'A', records, [], TEMPLATE)).toBe(4); // 3 + (특강)1
  });

  it("'기타' 슬롯 기록과 다른 이용자 기록은 제외한다", () => {
    const records = [
      rec({ id: 'r1', timeSlot: '기타', startTime: '09:00', endTime: '12:00', status: 'completed' }),
      rec({ id: 'r2', beneficiaryId: 'other', timeSlot: '특강', startTime: '09:00', endTime: '12:00', status: 'completed' }),
    ];
    expect(computeDayActivityHours(CID, 'A', records, [], TEMPLATE)).toBe(0);
  });

  it('기록·계획이 전혀 없으면 0', () => {
    expect(computeDayActivityHours(CID, 'A', [], [], TEMPLATE)).toBe(0);
  });
});
