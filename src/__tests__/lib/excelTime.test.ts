import { describe, it, expect } from 'vitest';
import { toHHmm } from '../../lib/excelTime';

describe('toHHmm', () => {
  it('빈 값(null/undefined/빈문자열)은 빈 문자열을 반환한다', () => {
    expect(toHHmm(null)).toBe('');
    expect(toHHmm(undefined)).toBe('');
    expect(toHHmm('')).toBe('');
  });

  it('엑셀 직렬 시간 소수를 HH:mm 으로 환산한다', () => {
    expect(toHHmm(0.5)).toBe('12:00'); // 0.5일 = 12:00
    expect(toHHmm(0.25)).toBe('06:00'); // 0.25일 = 06:00
    expect(toHHmm(0)).toBe('00:00');
  });

  it('숫자 환산은 분 단위로 반올림한다', () => {
    // 09:30 = 570분 = 0.39583... → 반올림으로 570분 복원
    expect(toHHmm(570 / (24 * 60))).toBe('09:30');
  });

  it('1.0(하루 전체)은 24로 모듈러되어 00:00 이 된다', () => {
    expect(toHHmm(1)).toBe('00:00');
  });

  it('1.0 초과(다음날로 넘어가는) 소수도 시를 24로 모듈러한다', () => {
    // 1.5일 = 36:00 → 12:00
    expect(toHHmm(1.5)).toBe('12:00');
  });

  it('문자열 "HH:mm" 패턴을 추출한다', () => {
    expect(toHHmm('09:30')).toBe('09:30');
    expect(toHHmm('13:05')).toBe('13:05');
  });

  it('한 자리 시는 2자리로 패딩한다', () => {
    expect(toHHmm('9:05')).toBe('09:05');
  });

  it('앞뒤 공백을 제거하고 추출한다', () => {
    expect(toHHmm('  09:30  ')).toBe('09:30');
  });

  it('문자열 안에 섞인 시간 패턴의 첫 매치를 사용한다', () => {
    expect(toHHmm('오전 9:05 시작')).toBe('09:05');
  });

  it('시간 형식을 인식할 수 없는 문자열은 빈 문자열을 반환한다', () => {
    expect(toHHmm('abc')).toBe('');
    expect(toHHmm('9시 30분')).toBe(''); // 콜론 패턴 없음
    expect(toHHmm('930')).toBe(''); // 콜론 없음
  });
});
