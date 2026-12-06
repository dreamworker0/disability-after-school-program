import { describe, it, expect } from 'vitest';
import { getRecordTimeRange, getRecordDurationHours, isValidTime } from '../../lib/activityRecordTime';
import type { SlotTimes } from '../../lib/activityRecordTime';

const slots: SlotTimes[] = [
  { name: '오전', startTime: '09:30', endTime: '12:00' },
  { name: '오후1', startTime: '13:00', endTime: '15:00' },
];

describe('activityRecordTime', () => {
  describe('isValidTime', () => {
    it('HH:mm 만 유효', () => {
      expect(isValidTime('09:30')).toBe(true);
      expect(isValidTime('')).toBe(false);
      expect(isValidTime(null)).toBe(false);
      expect(isValidTime('9')).toBe(false);
      expect(isValidTime('0930')).toBe(false);
    });
  });

  describe('getRecordTimeRange', () => {
    it('기록 자체 시간이 있으면 그대로 사용', () => {
      expect(getRecordTimeRange({ timeSlot: '오후1', startTime: '13:10', endTime: '14:50' }, slots))
        .toEqual({ start: '13:10', end: '14:50' });
    });

    it('기록 시간이 없으면 슬롯(이름 매칭) 시간으로 폴백', () => {
      expect(getRecordTimeRange({ timeSlot: '오전', startTime: null, endTime: null }, slots))
        .toEqual({ start: '09:30', end: '12:00' });
    });

    it('슬롯에 없으면 기본 템플릿으로 폴백', () => {
      // '오후2' 는 전달된 slots 에 없지만 DEFAULT_TEMPLATE 에 있음 (15:00~17:30)
      expect(getRecordTimeRange({ timeSlot: '오후2', startTime: null, endTime: null }, slots))
        .toEqual({ start: '15:00', end: '17:30' });
    });

    it('아무 매칭도 없으면 빈 문자열', () => {
      expect(getRecordTimeRange({ timeSlot: '알수없음', startTime: null, endTime: null }, slots))
        .toEqual({ start: '', end: '' });
    });

    it('시작만 유효하면 종료는 슬롯에서 보충', () => {
      expect(getRecordTimeRange({ timeSlot: '오전', startTime: '10:00', endTime: null }, slots))
        .toEqual({ start: '10:00', end: '12:00' });
    });
  });

  describe('getRecordDurationHours', () => {
    it('기록 시간 기준 시간 계산', () => {
      expect(getRecordDurationHours({ timeSlot: '오후1', startTime: '13:00', endTime: '15:00' }, slots)).toBe(2);
    });
    it('폴백 시간 기준 계산', () => {
      expect(getRecordDurationHours({ timeSlot: '오전', startTime: null, endTime: null }, slots)).toBe(2.5);
    });
    it('해석 불가하면 0', () => {
      expect(getRecordDurationHours({ timeSlot: '알수없음', startTime: null, endTime: null }, slots)).toBe(0);
    });
  });
});
