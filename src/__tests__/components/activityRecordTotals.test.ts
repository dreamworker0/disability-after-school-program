import { describe, it, expect } from 'vitest';
import { computeActivityRecordMinutes } from '../../components/admin/ActivityRecord/activityRecordTotals';
import type { ActivityRecord } from '../../types/activityRecord';

/**
 * 활동 기록 시간 합계 회귀 테스트.
 *
 * 직원 모바일 '하루 활동 기록'은 timeSlot 없이 등하원(startTime/endTime)만 담은 하루 단위
 * 기록을 저장한다. 과거에는 이 기록이 "추가" 조각으로 합계에 가산돼 슬롯 시간과 이중계산됐다.
 * 이제 timeSlot 없는 기록은 합계에서 제외되어야 한다.
 */

const DATE = '2026-06-16';
const CLIENT = 'c1';
const GROUP = 'A반';

function rec(overrides: Partial<ActivityRecord>): ActivityRecord {
  return {
    id: Math.random().toString(36).slice(2),
    date: DATE,
    beneficiaryId: CLIENT,
    beneficiaryName: '홍길동',
    timeSlot: null,
    startTime: null,
    endTime: null,
    programCategory: null,
    status: null,
    ...overrides,
  } as ActivityRecord;
}

const params = (records: ActivityRecord[]) => ({
  dynamicSlots: ['오전'],
  hiddenSlots: [],
  records,
  plans: [],
  selectedDate: DATE,
  selectedClient: CLIENT,
  clientGroup: GROUP,
  getSlotDefaultTime: () => ({ start: '10:00', end: '12:00' }),
});

describe('computeActivityRecordMinutes', () => {
  it('timeSlot 없는 직원 하루 기록(등하원)은 합계에 가산하지 않는다', () => {
    // 슬롯 '오전' 기본시간 10:00~12:00 = 120분만 잡혀야 한다.
    const records = [
      rec({ timeSlot: null, startTime: '12:00', endTime: '16:30', status: 'pending_review' }),
    ];
    expect(computeActivityRecordMinutes(params(records))).toBe(120);
  });

  it('timeSlot 있는 실제 추가 기록은 기존대로 합계에 가산한다', () => {
    // 슬롯 120분 + 추가 슬롯 '오후1' 13:00~14:00 = 60분 → 180분
    const records = [
      rec({ timeSlot: '오후1', startTime: '13:00', endTime: '14:00', status: 'completed' }),
    ];
    expect(computeActivityRecordMinutes(params(records))).toBe(180);
  });

  it('결석(timeSlot 없음·시간 없음) 기록도 합계에 영향을 주지 않는다', () => {
    const records = [
      rec({ timeSlot: null, startTime: '', endTime: '', status: 'absent', specialNote: '병원 진료' }),
    ];
    expect(computeActivityRecordMinutes(params(records))).toBe(120);
  });
});
