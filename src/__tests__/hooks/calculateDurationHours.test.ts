import { describe, it, expect } from 'vitest';
import { calculateDurationHours } from '../../hooks/monthlyActivityReport/utils';

describe('calculateDurationHours', () => {
  it('정상 구간의 시간을 시(hour) 단위로 계산한다', () => {
    expect(calculateDurationHours('09:00', '12:00')).toBe(3);
    expect(calculateDurationHours('09:30', '12:00')).toBe(2.5);
    expect(calculateDurationHours('17:30', '18:00')).toBe(0.5);
    expect(calculateDurationHours('09:00', '18:00')).toBe(9);
  });

  it('start 또는 end 가 비어 있으면 0 을 반환한다', () => {
    expect(calculateDurationHours('', '12:00')).toBe(0);
    expect(calculateDurationHours('09:00', '')).toBe(0);
    expect(calculateDurationHours('', '')).toBe(0);
  });

  it('종료가 시작과 같거나 빠르면 0 을 반환한다(음수 방지)', () => {
    expect(calculateDurationHours('12:00', '12:00')).toBe(0);
    expect(calculateDurationHours('12:00', '09:00')).toBe(0);
  });

  it('파싱 불가한 입력은 0 을 반환한다', () => {
    expect(calculateDurationHours('abc', 'def')).toBe(0);
    expect(calculateDurationHours('09:00', 'xx:yy')).toBe(0);
  });

  it('15분 단위도 소수 시간으로 정확히 환산한다', () => {
    expect(calculateDurationHours('09:00', '09:15')).toBe(0.25);
    expect(calculateDurationHours('09:00', '09:45')).toBe(0.75);
  });
});
