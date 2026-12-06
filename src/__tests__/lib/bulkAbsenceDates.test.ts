import { describe, it, expect } from 'vitest';
import { computeBulkAbsenceTargetInfo, listBulkAbsenceTargetDays } from '../../lib/bulkAbsenceDates';
import type { ActivityRecord } from '../../types/activityRecord';
import type { ScheduleSetting } from '../../types/scheduleSetting';

const CID = 'b1';
const rec = (o: Partial<ActivityRecord>): ActivityRecord => ({
  id: 'r', orgId: 'o', beneficiaryId: CID, beneficiaryName: '', date: '2026-06-15',
  timeSlot: null, startTime: null, endTime: null, programCategory: '', supportContent: '',
  paymentApproved: false, paymentModified: false, createdBy: '', createdAt: '', updatedAt: '',
  ...o,
}) as unknown as ActivityRecord;

describe('computeBulkAbsenceTargetInfo', () => {
  it('시작일/종료일이 비었거나 역순이면 null 을 반환한다', () => {
    expect(computeBulkAbsenceTargetInfo('', '2026-06-05', {}, [], CID)).toBeNull();
    expect(computeBulkAbsenceTargetInfo('2026-06-05', '', {}, [], CID)).toBeNull();
    expect(computeBulkAbsenceTargetInfo('2026-06-05', '2026-06-01', {}, [], CID)).toBeNull();
  });

  it('단일 평일 기간을 처리한다', () => {
    // 2026-06-01 은 월요일
    const info = computeBulkAbsenceTargetInfo('2026-06-01', '2026-06-01', {}, [], CID);
    expect(info).not.toBeNull();
    expect(info!.totalDays).toBe(1);
    expect(info!.allWeekdays).toEqual(['2026-06-01']);
    expect(info!.weekdays).toHaveLength(1);
    expect(info!.weekendCount).toBe(0);
    expect(info!.newDates).toEqual(['2026-06-01']);
    expect(info!.datesWithExisting).toEqual([]);
  });

  it('주말을 평일에서 제외한다', () => {
    // 2026-06-05(금) ~ 2026-06-08(월): 토(6), 일(7) 제외 → 금, 월만 평일
    const info = computeBulkAbsenceTargetInfo('2026-06-05', '2026-06-08', {}, [], CID);
    expect(info!.totalDays).toBe(4);
    expect(info!.allWeekdays).toEqual(['2026-06-05', '2026-06-08']);
    expect(info!.weekendCount).toBe(2);
  });

  it('공휴일을 평일에서 제외한다', () => {
    // 2026-06-01(월) ~ 2026-06-03(수), 6/2 를 공휴일로 지정
    const info = computeBulkAbsenceTargetInfo(
      '2026-06-01', '2026-06-03', { '2026-06-02': '지방선거' }, [], CID
    );
    expect(info!.allWeekdays).toEqual(['2026-06-01', '2026-06-03']);
    expect(info!.weekendCount).toBe(1); // 공휴일 1일이 평일 제외에 포함됨
    expect(info!.totalDays).toBe(3);
  });

  it('기존 기록(completed/pending_review/absent)이 있는 평일은 건너뛴다', () => {
    const records = [
      rec({ id: 'r1', beneficiaryId: CID, date: '2026-06-01', status: 'completed' }),
      rec({ id: 'r2', beneficiaryId: CID, date: '2026-06-03', status: 'pending_review' }),
      rec({ id: 'r3', beneficiaryId: CID, date: '2026-06-04', status: 'absent' }),
    ];
    const info = computeBulkAbsenceTargetInfo('2026-06-01', '2026-06-04', {}, records, CID);
    expect(info!.allWeekdays).toEqual(['2026-06-01', '2026-06-02', '2026-06-03', '2026-06-04']);
    expect(info!.datesWithExisting).toEqual(['2026-06-01', '2026-06-03', '2026-06-04']);
    expect(info!.newDates).toEqual(['2026-06-02']);
  });

  it('hidden 상태 기록은 기존 기록으로 보지 않는다', () => {
    const records = [rec({ id: 'r1', beneficiaryId: CID, date: '2026-06-01', status: 'hidden' })];
    const info = computeBulkAbsenceTargetInfo('2026-06-01', '2026-06-01', {}, records, CID);
    expect(info!.datesWithExisting).toEqual([]);
    expect(info!.newDates).toEqual(['2026-06-01']);
  });

  it('다른 당사자의 기록은 무시한다', () => {
    const records = [rec({ id: 'r1', beneficiaryId: 'other', date: '2026-06-01', status: 'completed' })];
    const info = computeBulkAbsenceTargetInfo('2026-06-01', '2026-06-01', {}, records, CID);
    expect(info!.datesWithExisting).toEqual([]);
    expect(info!.newDates).toEqual(['2026-06-01']);
  });

  it('주말만 있는 기간은 평일이 0개다', () => {
    // 2026-06-06(토) ~ 2026-06-07(일)
    const info = computeBulkAbsenceTargetInfo('2026-06-06', '2026-06-07', {}, [], CID);
    expect(info!.totalDays).toBe(2);
    expect(info!.allWeekdays).toEqual([]);
    expect(info!.weekdays).toEqual([]);
    expect(info!.newDates).toEqual([]);
    expect(info!.weekendCount).toBe(2);
  });

  it('주말 포함 설정이면 주말도 등록 대상에 넣는다', () => {
    const weekendIncluded: ScheduleSetting[] = [
      { id: 's1', effectiveFrom: '2026-06', excludeWeekends: false, excludeHolidays: false },
    ];
    // 2026-06-05(금) ~ 2026-06-08(월)
    const info = computeBulkAbsenceTargetInfo('2026-06-05', '2026-06-08', {}, [], CID, weekendIncluded);
    expect(info!.allWeekdays).toEqual(['2026-06-05', '2026-06-06', '2026-06-07', '2026-06-08']);
    expect(info!.weekendCount).toBe(0);
  });
});

describe('listBulkAbsenceTargetDays', () => {
  const fmt = (days: Date[]) =>
    days.map(d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`);

  it('설정 이력이 없으면 주말을 제외한다 (기존 동작)', () => {
    // 2026-06-05(금) ~ 2026-06-08(월)
    expect(fmt(listBulkAbsenceTargetDays('2026-06-05', '2026-06-08', {}, [])))
      .toEqual(['2026-06-05', '2026-06-08']);
  });

  it('기간이 여러 달에 걸치면 달마다 그 달의 설정을 적용한다', () => {
    // 6월은 주말 포함, 7월부터 다시 주말 제외
    const settings: ScheduleSetting[] = [
      { id: 's1', effectiveFrom: '2026-06', excludeWeekends: false, excludeHolidays: false },
      { id: 's2', effectiveFrom: '2026-07', excludeWeekends: true, excludeHolidays: true },
    ];
    // 2026-06-27(토) ~ 2026-07-05(일)
    const days = fmt(listBulkAbsenceTargetDays('2026-06-27', '2026-07-05', {}, settings));
    // 6월 주말(6/27 토, 6/28 일)은 포함, 7월 주말(7/4 토, 7/5 일)은 제외
    expect(days).toContain('2026-06-27');
    expect(days).toContain('2026-06-28');
    expect(days).not.toContain('2026-07-04');
    expect(days).not.toContain('2026-07-05');
    expect(days).toContain('2026-07-03');
  });

  it('공휴일은 주말 포함 설정이어도 항상 제외한다', () => {
    const settings: ScheduleSetting[] = [
      { id: 's1', effectiveFrom: '2026-06', excludeWeekends: false, excludeHolidays: false },
    ];
    const days = fmt(listBulkAbsenceTargetDays('2026-06-05', '2026-06-08', { '2026-06-06': '현충일' }, settings));
    expect(days).toEqual(['2026-06-05', '2026-06-07', '2026-06-08']);
  });
});
