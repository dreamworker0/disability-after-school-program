import { describe, it, expect } from 'vitest';
import { splitRecordForWindow, overlapsWindow, windowRemainders } from '../../lib/activityRecordSplit';

const rec = (timeSlot: string, programCategory: string) => ({ timeSlot, programCategory });

describe('activityRecordSplit', () => {
  describe('overlapsWindow', () => {
    it('겹침/비겹침/경계접촉 판정', () => {
      expect(overlapsWindow({ start: '13:30', end: '15:30' }, '15:00', '16:00')).toBe(true);
      expect(overlapsWindow({ start: '15:30', end: '17:00' }, '15:00', '16:00')).toBe(true);
      expect(overlapsWindow({ start: '16:00', end: '17:00' }, '15:00', '16:00')).toBe(false); // 경계 접촉
      expect(overlapsWindow({ start: '09:00', end: '12:00' }, '15:00', '16:00')).toBe(false);
      expect(overlapsWindow({ start: '', end: '' }, '15:00', '16:00')).toBe(false);
    });
  });

  describe('windowRemainders (일정 삽입 분할)', () => {
    it('오후2 13:30~15:30 + 창 15:00~16:00 → 앞 잔여 13:30~15:00', () => {
      expect(windowRemainders({ start: '13:30', end: '15:30' }, '15:00', '16:00'))
        .toEqual([{ startTime: '13:30', endTime: '15:00' }]);
    });
    it('취미여가 15:30~17:00 + 창 15:00~16:00 → 뒤 잔여 16:00~17:00', () => {
      expect(windowRemainders({ start: '15:30', end: '17:00' }, '15:00', '16:00'))
        .toEqual([{ startTime: '16:00', endTime: '17:00' }]);
    });
    it('종일 13:00~18:00 + 창 15:00~16:00 → 앞/뒤 잔여 둘', () => {
      expect(windowRemainders({ start: '13:00', end: '18:00' }, '15:00', '16:00'))
        .toEqual([{ startTime: '13:00', endTime: '15:00' }, { startTime: '16:00', endTime: '18:00' }]);
    });
    it('창에 완전 포함 15:10~15:50 → 잔여 없음', () => {
      expect(windowRemainders({ start: '15:10', end: '15:50' }, '15:00', '16:00')).toEqual([]);
    });
  });

  describe('splitRecordForWindow', () => {
    it('겹치지 않으면 null', () => {
      expect(splitRecordForWindow(rec('오전', '미술'), { start: '09:30', end: '12:00' }, '15:00', '16:00', '영화')).toBeNull();
    });

    it('좌측만 겹침: [13:30~15:30] + 창[15:00~16:00] → 좌측 잔여(update) + 중간 P(create)', () => {
      const r = splitRecordForWindow(rec('오후2', '체육'), { start: '13:30', end: '15:30' }, '15:00', '16:00', '영화');
      expect(r).toEqual({
        update: { timeSlot: '오후2', startTime: '13:30', endTime: '15:00', programCategory: '체육' },
        creates: [{ timeSlot: '영화', startTime: '15:00', endTime: '15:30', programCategory: '영화' }],
      });
    });

    it('우측만 겹침: [15:30~17:00] + 창[15:00~16:00] → 중간 P(update) + 우측 잔여(create)', () => {
      const r = splitRecordForWindow(rec('오후송영', '송영'), { start: '15:30', end: '17:00' }, '15:00', '16:00', '영화');
      expect(r).toEqual({
        update: { timeSlot: '영화', startTime: '15:30', endTime: '16:00', programCategory: '영화' },
        creates: [{ timeSlot: '오후송영', startTime: '16:00', endTime: '17:00', programCategory: '송영' }],
      });
    });

    it('양쪽 겹침(창이 기록 내부): [13:00~18:00] + 창[15:00~16:00] → 3조각', () => {
      const r = splitRecordForWindow(rec('종일', '돌봄'), { start: '13:00', end: '18:00' }, '15:00', '16:00', '영화');
      expect(r).toEqual({
        update: { timeSlot: '종일', startTime: '13:00', endTime: '15:00', programCategory: '돌봄' },
        creates: [
          { timeSlot: '영화', startTime: '15:00', endTime: '16:00', programCategory: '영화' },
          { timeSlot: '종일', startTime: '16:00', endTime: '18:00', programCategory: '돌봄' },
        ],
      });
    });

    it('기록이 창에 완전 포함: [15:10~15:50] + 창[15:00~16:00] → 전체 P 로 recolor(update만)', () => {
      const r = splitRecordForWindow(rec('오후2', '체육'), { start: '15:10', end: '15:50' }, '15:00', '16:00', '영화');
      expect(r).toEqual({
        update: { timeSlot: '영화', startTime: '15:10', endTime: '15:50', programCategory: '영화' },
        creates: [],
      });
    });

    it('총 시간 보존: 좌측+중간 합이 원본과 같다', () => {
      const r = splitRecordForWindow(rec('오후2', '체육'), { start: '13:30', end: '15:30' }, '15:00', '16:00', '영화')!;
      const all = [r.update, ...r.creates];
      const mins = (s: string) => { const [h, m] = s.split(':').map(Number); return h * 60 + m; };
      const total = all.reduce((sum, p) => sum + (mins(p.endTime) - mins(p.startTime)), 0);
      expect(total).toBe(mins('15:30') - mins('13:30')); // 120분 보존
    });
  });
});
