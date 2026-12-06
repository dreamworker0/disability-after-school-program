import { describe, it, expect } from 'vitest';
import {
  toLocalDateStr,
  toLocalMonthStr,
  formatTimestamp,
  formatTimestampShort,
  formatTimestampTime,
  formatTimestampFull,
  formatDateKr,
} from '../../lib/dateUtils';

// Firestore Timestamp 흉내: toDate() 로 로컬 Date 를 반환한다.
const tsOf = (d: Date) => ({ toDate: () => d });

describe('toLocalDateStr', () => {
  it('로컬 날짜를 YYYY-MM-DD 로 0 패딩해 반환한다', () => {
    expect(toLocalDateStr(new Date(2026, 0, 5))).toBe('2026-01-05'); // 1월 5일
    expect(toLocalDateStr(new Date(2026, 11, 31))).toBe('2026-12-31');
  });

  it('인자가 없으면 오늘 날짜 형식을 반환한다', () => {
    expect(toLocalDateStr()).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});

describe('toLocalMonthStr', () => {
  it('로컬 연-월을 YYYY-MM 로 반환한다', () => {
    expect(toLocalMonthStr(new Date(2026, 0, 5))).toBe('2026-01');
    expect(toLocalMonthStr(new Date(2024, 8, 30))).toBe('2024-09');
  });

  it('인자가 없으면 이번 달 형식을 반환한다', () => {
    expect(toLocalMonthStr()).toMatch(/^\d{4}-\d{2}$/);
  });
});

describe('formatTimestamp / Short / Time — 가드 절', () => {
  it('toDate 없는 입력은 안전한 폴백을 반환한다', () => {
    expect(formatTimestamp(null)).toBe('-');
    expect(formatTimestamp(undefined)).toBe('-');
    expect(formatTimestamp('2026-01-05')).toBe('-'); // 문자열엔 toDate 없음
    expect(formatTimestamp({ seconds: 123 })).toBe('-');

    expect(formatTimestampShort(null)).toBe('-');
    expect(formatTimestampTime(null)).toBe(''); // Time 은 빈 문자열 폴백
  });

  it('유효한 Timestamp 는 비폴백 문자열을 반환한다', () => {
    const ts = tsOf(new Date(2026, 0, 5, 14, 30));
    expect(formatTimestamp(ts)).not.toBe('-');
    expect(formatTimestamp(ts)).toContain('5'); // 일자 5 포함
  });

  it('formatTimestampShort 는 M/D(요일) 형태를 따른다', () => {
    const ts = tsOf(new Date(2026, 0, 5, 9, 0)); // 1/5
    expect(formatTimestampShort(ts)).toMatch(/^1\/5\(.+\)$/);
  });

  it('formatTimestampTime 은 유효 입력에 비어있지 않은 시각을 반환한다', () => {
    const ts = tsOf(new Date(2026, 0, 5, 14, 30));
    expect(formatTimestampTime(ts).length).toBeGreaterThan(0);
  });
});

describe('formatTimestampFull', () => {
  it('falsy 입력은 null 을 반환한다', () => {
    expect(formatTimestampFull(null)).toBeNull();
    expect(formatTimestampFull(undefined)).toBeNull();
    expect(formatTimestampFull('')).toBeNull();
  });

  it('유효하지 않은 날짜 문자열은 null 을 반환한다', () => {
    expect(formatTimestampFull('not-a-date')).toBeNull();
  });

  it('ISO(로컬) 문자열을 YYYY.MM.DD HH:MM 로 포맷한다', () => {
    expect(formatTimestampFull('2026-01-05T14:30:00')).toBe('2026.01.05 14:30');
  });

  it('Date 객체를 로컬 필드 기준으로 포맷한다', () => {
    expect(formatTimestampFull(new Date(2026, 0, 5, 9, 5))).toBe('2026.01.05 09:05');
  });

  it('Timestamp(toDate) 입력도 포맷한다', () => {
    expect(formatTimestampFull(tsOf(new Date(2024, 11, 31, 23, 59)))).toBe('2024.12.31 23:59');
  });
});

describe('formatDateKr', () => {
  it('YYYY-MM-DD 를 한국어 날짜로 변환한다(일자 포함)', () => {
    const result = formatDateKr('2026-01-05');
    expect(result).toContain('5');
    expect(result).not.toBe('Invalid Date');
  });
});
