import { describe, it, expect } from 'vitest';
import {
  isTerminatedBeforeMonth,
  isTerminatedBeforeDate,
  isInServiceForMonth,
  isInServiceOnDate,
} from '../../lib/beneficiaryPeriod';

/** 사용자가 예시로 든 기준: 등록 2026-01-01, 종결 2026-08-31 */
const terminatedAtMonthEnd = { registrationDate: '2026-01-01', terminationDate: '2026-08-31' };
/** 월 중간 종결 */
const terminatedMidMonth = { registrationDate: '2026-01-01', terminationDate: '2026-08-15' };
/** 종결일자 미입력 (이용 중) */
const ongoing = { registrationDate: '2026-01-01' };

describe('isTerminatedBeforeMonth', () => {
  it('종결월까지는 대상에 남는다', () => {
    expect(isTerminatedBeforeMonth(terminatedAtMonthEnd, '2026-08')).toBe(false);
    expect(isTerminatedBeforeMonth(terminatedMidMonth, '2026-08')).toBe(false);
  });

  it('종결월 다음 달부터 제외된다', () => {
    expect(isTerminatedBeforeMonth(terminatedAtMonthEnd, '2026-09')).toBe(true);
    expect(isTerminatedBeforeMonth(terminatedMidMonth, '2026-09')).toBe(true);
  });

  it('종결일자가 없으면 언제나 대상이다', () => {
    expect(isTerminatedBeforeMonth(ongoing, '2027-12')).toBe(false);
  });

  it('미래 종결일자(미리 입력)는 아직 영향을 주지 않는다', () => {
    expect(isTerminatedBeforeMonth(terminatedAtMonthEnd, '2026-03')).toBe(false);
  });
});

describe('isTerminatedBeforeDate', () => {
  it('종결일 당일까지는 입력할 수 있다', () => {
    expect(isTerminatedBeforeDate(terminatedAtMonthEnd, '2026-08-31')).toBe(false);
    expect(isTerminatedBeforeDate(terminatedMidMonth, '2026-08-15')).toBe(false);
  });

  it('종결일 다음 날부터 막힌다', () => {
    expect(isTerminatedBeforeDate(terminatedAtMonthEnd, '2026-09-01')).toBe(true);
    expect(isTerminatedBeforeDate(terminatedMidMonth, '2026-08-16')).toBe(true);
  });

  it('ISO 타임스탬프 문자열도 날짜 부분만 비교한다', () => {
    const isoTermination = { terminationDate: '2026-08-31T00:00:00.000Z' };
    expect(isTerminatedBeforeDate(isoTermination, '2026-08-31T15:00:00.000Z')).toBe(false);
    expect(isTerminatedBeforeDate(isoTermination, '2026-09-01')).toBe(true);
  });

  it('종결일자가 없으면 막지 않는다', () => {
    expect(isTerminatedBeforeDate(ongoing, '2030-01-01')).toBe(false);
  });
});

describe('isInServiceForMonth', () => {
  it('등록월 이전에는 대상이 아니다', () => {
    expect(isInServiceForMonth(terminatedAtMonthEnd, '2025-12')).toBe(false);
  });

  it('등록월 ~ 종결월 사이는 대상이다', () => {
    expect(isInServiceForMonth(terminatedAtMonthEnd, '2026-01')).toBe(true);
    expect(isInServiceForMonth(terminatedAtMonthEnd, '2026-08')).toBe(true);
  });

  it('종결월 이후는 대상이 아니다', () => {
    expect(isInServiceForMonth(terminatedAtMonthEnd, '2026-09')).toBe(false);
  });
});

describe('isInServiceOnDate', () => {
  it('등록일 이전에는 대상이 아니다', () => {
    expect(isInServiceOnDate(terminatedAtMonthEnd, '2025-12-31')).toBe(false);
  });

  it('등록일 ~ 종결일 사이는 대상이다', () => {
    expect(isInServiceOnDate(terminatedAtMonthEnd, '2026-01-01')).toBe(true);
    expect(isInServiceOnDate(terminatedAtMonthEnd, '2026-08-31')).toBe(true);
  });

  it('종결일 이후는 대상이 아니다', () => {
    expect(isInServiceOnDate(terminatedAtMonthEnd, '2026-09-01')).toBe(false);
  });

  it('등록일자·종결일자가 모두 없으면 항상 대상이다', () => {
    expect(isInServiceOnDate({}, '2026-05-05')).toBe(true);
  });
});
