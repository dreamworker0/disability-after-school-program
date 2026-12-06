/**
 * 바우처 엑셀 파서 유틸 테스트.
 *
 * 이 함수들은 바우처 결제 업로드의 월 버킷팅(yearMonth)과 활동 기록지 대조의
 * 기준 날짜(서비스일자)를 결정한다 — 틀리면 정산 검수 전체가 어긋난다.
 * (2026-06 "시작시간 매칭" 사건의 진원지 — resolveVoucherServiceDate 계약을 고정한다)
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  parseAmount,
  parseUsedHours,
  parseDateString,
  resolveVoucherServiceDate,
  detectYearMonth,
  getRowYearMonth,
  type VoucherRow,
} from '../../utils/voucherParserUtils';

describe('parseAmount', () => {
  it('숫자는 그대로 반환한다', () => {
    expect(parseAmount(12000)).toBe(12000);
  });

  it('통화 문자열에서 숫자만 추출한다', () => {
    expect(parseAmount('12,000원')).toBe(12000);
    expect(parseAmount('₩5,500')).toBe(5500);
  });

  it('음수(취소 금액)를 보존한다', () => {
    expect(parseAmount('-3,000')).toBe(-3000);
  });

  it('빈 값·해석 불가 값은 0', () => {
    expect(parseAmount('')).toBe(0);
    expect(parseAmount(undefined)).toBe(0);
    expect(parseAmount(null)).toBe(0);
    expect(parseAmount('금액없음')).toBe(0);
  });

  it('문자열 숫자·소수점 금액을 해석한다', () => {
    expect(parseAmount('5000')).toBe(5000);
    expect(parseAmount('12,000.5')).toBe(12000.5);
    expect(parseAmount(' 12,000 ')).toBe(12000);
  });

  it('0은 0으로 반환한다 (숫자 0과 문자열 "0" 모두)', () => {
    expect(parseAmount(0)).toBe(0);
    expect(parseAmount('0')).toBe(0);
  });

  it('음수 숫자 셀(취소 행)을 그대로 반환한다', () => {
    expect(parseAmount(-3000)).toBe(-3000);
  });

  // 2026-06 수정: 과거에는 typeof NaN === 'number' 라서 NaN이 그대로 통과해
  // 합산을 오염시킬 수 있었다. 이제 유한값만 통과하고 NaN은 0으로 정규화된다.
  it('숫자형 NaN은 0으로 정규화된다 (합산 오염 방지)', () => {
    expect(parseAmount(NaN)).toBe(0);
  });

  // 현재 동작 문서화: 후행 마이너스('3,000-' 은행식 표기)는 '3000-' → NaN → 0이 된다.
  it('[현재 동작] 후행 마이너스 표기는 0으로 떨어진다', () => {
    expect(parseAmount('3,000-')).toBe(0);
  });
});

describe('parseUsedHours (HMM 표기 → 시간)', () => {
  it('430 → 4시간 30분 = 4.5', () => {
    expect(parseUsedHours(430)).toBe(4.5);
  });

  it('600 → 6시간', () => {
    expect(parseUsedHours(600)).toBe(6);
  });

  it('30 → 30분 = 0.5', () => {
    expect(parseUsedHours(30)).toBe(0.5);
  });

  it('0·빈 값·NaN → 0', () => {
    expect(parseUsedHours(0)).toBe(0);
    expect(parseUsedHours('')).toBe(0);
    expect(parseUsedHours('시간')).toBe(0);
    expect(parseUsedHours(null)).toBe(0);
    expect(parseUsedHours(undefined)).toBe(0);
  });

  it('문자열 HMM 표기도 해석한다', () => {
    expect(parseUsedHours('430')).toBe(4.5);
    expect(parseUsedHours('30')).toBe(0.5);
  });

  it('두 자리 시간(10시간 이상)을 해석한다', () => {
    expect(parseUsedHours(1030)).toBe(10.5);
    expect(parseUsedHours(1200)).toBe(12);
  });

  // 현재 동작 문서화: 분 자리가 60 이상이어도 검증 없이 60으로 나눈다 (90 → 1.5시간).
  // HMM 표기에서 90(=0시간 90분?)은 비정상 입력이지만 1.5로 환산된다.
  it('[현재 동작] 분 자리 60 이상은 검증 없이 환산된다', () => {
    expect(parseUsedHours(90)).toBe(1.5);
  });

  // 2026-06 수정: 과거에는 JS floor/모듈로의 음수 의미론 때문에 -430이 -5.5로
  // 환산됐다(Math.floor(-4.3) = -5, -430 % 100 = -30). 이제 절대값 환산 후 부호 적용.
  it('음수 HMM(취소 행)은 -4.5로 올바르게 환산된다', () => {
    expect(parseUsedHours(-430)).toBe(-4.5);
    expect(parseUsedHours(-30)).toBe(-0.5);
  });
});

describe('parseDateString', () => {
  it('엑셀 시리얼 숫자를 yyyy-MM-dd 로 변환한다', () => {
    // 2026-01-01 = 시리얼 46023 (1899-12-30 기준)
    expect(parseDateString(46023)).toBe('2026-01-01');
  });

  it('점 구분 날짜를 하이픈으로 정규화한다', () => {
    expect(parseDateString('2026.01.05')).toBe('2026-01-05');
  });

  it('빈 값은 빈 문자열', () => {
    expect(parseDateString('')).toBe('');
    expect(parseDateString(null)).toBe('');
    expect(parseDateString(undefined)).toBe('');
  });

  it('시간 소수가 붙은 엑셀 시리얼도 날짜 부분만 반환한다', () => {
    // 46023.75 = 2026-01-01 18:00
    expect(parseDateString(46023.75)).toBe('2026-01-01');
  });

  it('공백·후행 점이 섞인 한국식 점 구분 날짜를 정규화한다', () => {
    // '2026. 01. 05.' — 관공서 엑셀에서 흔한 표기
    expect(parseDateString('2026. 01. 05.')).toBe('2026-01-05');
  });

  it('하이픈 날짜·시간 포함 문자열은 그대로 통과한다', () => {
    expect(parseDateString('2026-01-05')).toBe('2026-01-05');
    expect(parseDateString('2026-01-05 14:30:00')).toBe('2026-01-05 14:30:00');
  });

  it('앞뒤 공백을 제거한다', () => {
    expect(parseDateString('  2026.01.05  ')).toBe('2026-01-05');
  });

  // 현재 동작 문서화: 20000 이하 숫자(엑셀 시리얼 범위 밖)는 날짜 변환 없이
  // 문자열로 그대로 반환된다.
  it('[현재 동작] 20000 이하 숫자는 시리얼로 보지 않고 문자열로 반환한다', () => {
    expect(parseDateString(100)).toBe('100');
  });

  // 현재 동작 문서화: 슬래시 구분 날짜는 정규화하지 않는다 (점 구분만 처리).
  it('[현재 동작] 슬래시 구분 날짜는 정규화되지 않는다', () => {
    expect(parseDateString('2026/01/05')).toBe('2026/01/05');
  });
});

describe('resolveVoucherServiceDate (대조 기준 서비스일자)', () => {
  it('연도 포함 전체 날짜는 그대로 쓴다', () => {
    expect(resolveVoucherServiceDate('2026-01-08 09:30', '2026-02-01')).toBe('2026-01-08');
    expect(resolveVoucherServiceDate('2026/1/8', '')).toBe('2026-01-08');
  });

  it('엑셀 시리얼 숫자(시간 소수 포함)를 날짜로 해석한다', () => {
    // 46062.40347... = 2026-02-09 09:41경 (실데이터에서 관찰된 형식)
    expect(resolveVoucherServiceDate('46062.40347222222', '2026-02-09')).toBe('2026-02-09');
  });

  it('연도 없는 MM-DD 는 승인일시의 연도를 빌린다 (소급결제 핵심 경로)', () => {
    expect(resolveVoucherServiceDate('01-08 09:30', '2026-01-08 17:38:37')).toBe('2026-01-08');
    // 서비스 1월, 승인 2월(소급) — 같은 해
    expect(resolveVoucherServiceDate('01-28 10:00', '2026-02-03 11:00:00')).toBe('2026-01-28');
  });

  it('연말·연초 경계를 보정한다', () => {
    // 서비스 12월, 승인 다음 해 1월 → 서비스는 전년도
    expect(resolveVoucherServiceDate('12-31 23:00', '2027-01-02 10:00:00')).toBe('2026-12-31');
    // 승인 12월, 서비스 다음 해 1월(선승인 가정) → 서비스는 다음 해
    expect(resolveVoucherServiceDate('01-02 09:00', '2026-12-30 10:00:00')).toBe('2027-01-02');
  });

  it('시간만 있으면(HH:mm) 승인일시 날짜로 폴백한다', () => {
    expect(resolveVoucherServiceDate('09:30', '2026-01-08 17:38:37')).toBe('2026-01-08');
  });

  it('둘 다 해석 불가면 빈 문자열', () => {
    expect(resolveVoucherServiceDate('', '')).toBe('');
    expect(resolveVoucherServiceDate(undefined, undefined)).toBe('');
    expect(resolveVoucherServiceDate('시작시간없음', '승인일시없음')).toBe('');
  });

  it('점·슬래시 구분 전체 날짜와 한 자리 월일을 정규화한다', () => {
    expect(resolveVoucherServiceDate('2026.01.08 09:30', '')).toBe('2026-01-08');
    expect(resolveVoucherServiceDate('2026-1-8 09:30', '')).toBe('2026-01-08');
  });

  it('정수 엑셀 시리얼 문자열도 날짜로 해석한다', () => {
    // 46062 = 2026-02-09
    expect(resolveVoucherServiceDate('46062', '')).toBe('2026-02-09');
  });

  it('MM/DD·MM.DD 구분자와 한 자리 월일도 승인 연도를 빌려 패딩한다', () => {
    expect(resolveVoucherServiceDate('1/8 09:00', '2026-01-08 17:00:00')).toBe('2026-01-08');
    expect(resolveVoucherServiceDate('01.08 09:00', '2026-01-10 17:00:00')).toBe('2026-01-08');
  });

  it('시작시간이 없으면 승인일시 날짜로 폴백한다 (점 구분 포함)', () => {
    expect(resolveVoucherServiceDate(undefined, '2026-02-03 11:00:00')).toBe('2026-02-03');
    expect(resolveVoucherServiceDate('', '2026.2.3')).toBe('2026-02-03');
  });

  it('MM-DD인데 승인일시에 연도가 없으면 빈 문자열', () => {
    // 연도 출처가 없으므로 해석 포기 — 호출부 fallback 책임
    expect(resolveVoucherServiceDate('01-08 09:30', '01-08')).toBe('');
  });

  it('승인일시가 연도만 있어도(월 비교 불가) 그 연도를 빌린다', () => {
    expect(resolveVoucherServiceDate('01-08 09:30', '2026')).toBe('2026-01-08');
  });
});

const row = (startTime: string, approvedAt: string): VoucherRow => ({
  seq: 1,
  approvedAt,
  serviceType: '방과후활동',
  beneficiaryName: '홍길동',
  amount: 0,
  usedHours: 0,
  startTime,
});

describe('getRowYearMonth (월 버킷팅)', () => {
  it('서비스일자(시작시간) 기준 월을 쓴다 — 승인 월이 달라도', () => {
    expect(getRowYearMonth(row('01-28 10:00', '2026-02-03 11:00:00'), '2026-02')).toBe('2026-01');
  });

  it('해석 불가면 fallback 을 쓴다', () => {
    expect(getRowYearMonth(row('', ''), '2026-05')).toBe('2026-05');
  });

  it('시작시간이 없으면 승인일시 월을 쓴다', () => {
    expect(getRowYearMonth(row('', '2026-03-05 10:00:00'), '2026-05')).toBe('2026-03');
  });

  it('엑셀 시리얼 시작시간도 월 버킷팅에 쓴다', () => {
    // 46062.40347 = 2026-02-09 09:41경
    expect(getRowYearMonth(row('46062.40347222222', '2026-03-01 10:00:00'), '2026-03')).toBe('2026-02');
  });
});

describe('detectYearMonth', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('첫 유효 행의 서비스 월을 감지한다', () => {
    expect(detectYearMonth([
      row('', ''), // 해석 불가 행은 건너뜀
      row('01-08 09:30', '2026-01-08 17:38:37'),
    ])).toBe('2026-01');
  });

  it('전체 날짜 시작시간이 있으면 그 월을 감지한다', () => {
    expect(detectYearMonth([row('2026-04-15 09:00', '2026-05-01 10:00:00')])).toBe('2026-04');
  });

  it('유효 행이 없으면 yyyy-MM 형식의 폴백(당월)을 반환한다', () => {
    expect(detectYearMonth([row('', '')])).toMatch(/^\d{4}-\d{2}$/);
  });

  it('빈 배열이면 당월을 반환한다', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 5, 12)); // 2026-06-12
    expect(detectYearMonth([])).toBe('2026-06');
  });
});
