import { describe, it, expect } from 'vitest';
import { assignFundSources, type FlatSlot } from '../../hooks/monthlyActivityReport/utils';

const slot = (date: string, startTime: string, endTime: string, hours: number, category: FlatSlot['category'] = '내부', program = '활동'): FlatSlot => ({
  date,
  dayStr: '1',
  dayOfWeek: '월',
  provider: 'P',
  startTime,
  endTime,
  category,
  program,
  hours,
});

describe('assignFundSources', () => {
  it('국비 한도 미만 — 모든 슬롯이 국비', () => {
    const slots = [slot('2026-04-01', '09:00', '10:00', 1), slot('2026-04-02', '09:00', '10:00', 1)];
    const out = assignFundSources(slots, 132);
    expect([...out.values()].flat().every(s => s.fund === '국')).toBe(true);
  });

  it('한도 경계 슬롯을 두 조각으로 분할 (점심 11:30~12:30 → 11:30~12:00 국, 12:00~12:30 시)', () => {
    const slots: FlatSlot[] = [
      slot('2026-04-01', '09:00', '17:30', 131.5),
      slot('2026-04-02', '11:30', '12:30', 1, '내부', '점심식사'),
    ];
    const out = assignFundSources(slots, 132);
    const apr2 = out.get('2026-04-02')!;
    expect(apr2).toHaveLength(2);
    expect(apr2[0]).toMatchObject({ fund: '국', startTime: '11:30', endTime: '12:00' });
    expect(apr2[1]).toMatchObject({ fund: '시', startTime: '12:00', endTime: '12:30' });
  });

  it('한도 초과분은 시', () => {
    const slots = [slot('2026-04-01', '09:00', '10:00', 132), slot('2026-04-02', '09:00', '10:00', 5)];
    const out = assignFundSources(slots, 132);
    expect(out.get('2026-04-01')![0].fund).toBe('국');
    expect(out.get('2026-04-02')![0].fund).toBe('시');
  });

  it('시간순으로 정렬 후 누적', () => {
    const slots = [
      slot('2026-04-02', '09:00', '10:00', 1),
      slot('2026-04-01', '09:00', '10:00', 1),
    ];
    const out = assignFundSources(slots, 132);
    expect(out.get('2026-04-01')![0].fund).toBe('국');
    expect(out.get('2026-04-02')![0].fund).toBe('국');
  });
});
