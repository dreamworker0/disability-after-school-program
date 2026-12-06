/**
 * computeDiscrepancies / computeVoucherHours 단위 테스트 — 바우처-활동기록 대조 코어.
 *
 * monthlyReportRegression.test.ts 가 다루는 케이스(스냅샷, 결제만 있는 날 일지누락,
 * 취소 상쇄 일지누락 제외, 결제구분 기본 부호)는 중복하지 않는다. 여기서는:
 *  - 주말/공휴일 스킵 규칙(기록 유무 분기)
 *  - 시간 불일치(mismatch): 바우처 결제 시간과 활동 시간(기록 우선, 없으면 계획) 대조.
 *    바우처 미업로드 달은 검사하지 않고, 결제 0인 날은 결제누락만 잡는다.
 *  - 계획미비(missingPlan): 프로그램 없는 기록 / 자동 슬롯(송영·점심)만 있는 활동
 *  - 결제누락(missingVoucher): 날짜 매칭·취소 행 제외·취소 후 재결제·이름 공백 정규화·미등록 이용자
 *  - 월 경계: 전월 결제는 이번 달 일지누락으로 잡지 않음
 *  - 부동소수점 허용오차(30초) 비교 — 누적 가산 오차로 인한 거짓 불일치 방지
 */
import { describe, it, expect } from 'vitest';
import { computeDiscrepancies, computeVoucherHours, computeVoucherComparisonHours } from '../../../hooks/monthlyActivityReport/monthlyReportCalculations';
import { DEFAULT_TEMPLATE } from '../../../hooks/monthlyActivityReport/utils';

const MON = '2026-06-08'; // 월요일
const SAT = '2026-06-06'; // 토요일

const b1 = { id: 'b1', name: '홍길동', isActive: true };

function makeCtx(over: Record<string, unknown> = {}): any {
  return {
    activeClients: [b1],
    clientMapByName: new Map([['홍길동', b1]]),
    matchingsByClient: new Map([['b1', 'A반']]),
    daysInMonth: [new Date(`${MON}T00:00:00`)],
    plansByDate: new Map<string, any[]>(),
    recordsByDate: new Map<string, any[]>(),
    holidays: {},
    activeTemplate: DEFAULT_TEMPLATE,
    dailyPlanTemplatesData: [],
    monthlyActivities: [],
    vouchers: [],
    ...over,
  };
}

const groupPlan = (date: string, timeSlot: string, program: string, startTime: string, endTime: string) =>
  ({ id: `p-${date}-${timeSlot}`, date, timeSlot, group: 'A반', program, startTime, endTime });

const rec = (date: string, timeSlot: string, programCategory: string, over: Record<string, unknown> = {}) =>
  ({ id: `r-${date}-${timeSlot}`, beneficiaryId: 'b1', date, timeSlot, programCategory, status: 'completed', startTime: null, endTime: null, ...over });

describe('computeDiscrepancies — 주말/공휴일 스킵', () => {
  it('주말에 계획만 있으면 집계하지 않는다', () => {
    const stats = computeDiscrepancies(makeCtx({
      daysInMonth: [new Date(`${SAT}T00:00:00`)],
      plansByDate: new Map([[SAT, [groupPlan(SAT, '오전', '미술', '09:30', '12:00')]]]),
    }));
    expect(stats.b1.match + stats.b1.mismatch + stats.b1.missingPlan).toBe(0);
  });

  it('주말이라도 완료 기록이 있으면 집계한다', () => {
    const stats = computeDiscrepancies(makeCtx({
      daysInMonth: [new Date(`${SAT}T00:00:00`)],
      plansByDate: new Map([[SAT, [groupPlan(SAT, '오전', '미술', '09:30', '12:00')]]]),
      recordsByDate: new Map([[SAT, [rec(SAT, '오전', '미술')]]]),
    }));
    expect(stats.b1.match).toBe(1);
    expect(stats.b1.mismatch).toBe(0);
  });

  it('공휴일에 계획만 있으면 집계하지 않는다', () => {
    const stats = computeDiscrepancies(makeCtx({
      holidays: { [MON]: '임시공휴일' },
      plansByDate: new Map([[MON, [groupPlan(MON, '오전', '미술', '09:30', '12:00')]]]),
    }));
    expect(stats.b1.match + stats.b1.mismatch + stats.b1.missingPlan).toBe(0);
  });

  it('주말 포함 설정이면 주말도 평일과 같이 검사한다', () => {
    // 주말이 운영일이면 기록 없는 계획은 '기록 누락'으로 잡혀야 한다.
    const stats = computeDiscrepancies(makeCtx({
      excludeWeekends: false,
      daysInMonth: [new Date(`${SAT}T00:00:00`)],
      plansByDate: new Map([[SAT, [groupPlan(SAT, '오전', '미술', '09:30', '12:00')]]]),
    }));
    expect(stats.b1.match + stats.b1.mismatch + stats.b1.missingPlan).toBeGreaterThan(0);
  });

  it('주말 포함 설정이어도 공휴일은 계속 건너뛴다', () => {
    const stats = computeDiscrepancies(makeCtx({
      excludeWeekends: false,
      holidays: { [MON]: '임시공휴일' },
      plansByDate: new Map([[MON, [groupPlan(MON, '오전', '미술', '09:30', '12:00')]]]),
    }));
    expect(stats.b1.match + stats.b1.mismatch + stats.b1.missingPlan).toBe(0);
  });
});

describe('computeDiscrepancies — match/mismatch 판정 (바우처 시간 대조)', () => {
  const monVoucher = (totalMinutes: number) => ({
    beneficiaryName: '홍길동', paymentType: '정상결제', serviceType: '방과후활동',
    startTime: `${MON} 09:35`, approvedAt: `${MON} 17:00:00`, totalMinutes,
  });

  it('계획만 있고 기록이 없는 평일은 정상(match)으로 본다(바우처 미업로드 시 일지 미작성 원칙)', () => {
    // 바우처 미업로드 달에 한해 유지되는 원칙. 바우처가 업로드된 달에서 계획만 있고 결제가
    // 없는 날은 결제누락으로 잡힌다 — '결제누락: 계획만 있는 날 포함' describe 참고.
    const stats = computeDiscrepancies(makeCtx({
      plansByDate: new Map([[MON, [groupPlan(MON, '오전', '미술', '09:30', '12:00')]]]),
    }));
    expect(stats.b1.match).toBe(1);
    expect(stats.b1.mismatch).toBe(0);
  });

  it('바우처 미업로드면 계획·기록 시간이 달라도 시간다름으로 잡지 않는다', () => {
    const stats = computeDiscrepancies(makeCtx({
      plansByDate: new Map([[MON, [groupPlan(MON, '오후1', '체육', '13:00', '15:00')]]]),
      recordsByDate: new Map([[MON, [rec(MON, '오후1', '체육', { startTime: '13:00', endTime: '14:00' })]]]),
      vouchers: [],
    }));
    expect(stats.b1.mismatch).toBe(0);
    expect(stats.b1.match).toBe(1);
  });

  it('기록 시간이 바우처 결제 시간과 다르면 mismatch 로 잡고 날짜를 기록한다', () => {
    // 기록 1h(13:00~14:00) vs 결제 2h
    const stats = computeDiscrepancies(makeCtx({
      plansByDate: new Map([[MON, [groupPlan(MON, '오후1', '체육', '13:00', '15:00')]]]),
      recordsByDate: new Map([[MON, [rec(MON, '오후1', '체육', { startTime: '13:00', endTime: '14:00' })]]]),
      vouchers: [monVoucher(120)],
    }));
    expect(stats.b1.mismatch).toBe(1);
    expect(stats.b1.firstMismatchDate).toBe(MON);
    expect(stats.b1.mismatchDates).toEqual([MON]);
    expect(stats.b1.issueDates).toContain(MON);
  });

  it('기록 시간이 바우처와 일치하면 계획 시간이 달라도 match (조퇴 등)', () => {
    // 계획 2.5h(09:30~12:00), 기록 1.5h(09:30~11:00) = 결제 1.5h → 일치
    const stats = computeDiscrepancies(makeCtx({
      plansByDate: new Map([[MON, [groupPlan(MON, '오전', '미술', '09:30', '12:00')]]]),
      recordsByDate: new Map([[MON, [rec(MON, '오전', '미술', { startTime: '09:30', endTime: '11:00' })]]]),
      vouchers: [monVoucher(90)],
    }));
    expect(stats.b1.mismatch).toBe(0);
    expect(stats.b1.match).toBe(1);
  });

  it('기록이 없으면 계획 시간을 바우처와 비교한다 — 일치하면 match', () => {
    const stats = computeDiscrepancies(makeCtx({
      plansByDate: new Map([[MON, [groupPlan(MON, '오전', '미술', '09:30', '12:00')]]]),
      vouchers: [monVoucher(150)],
    }));
    expect(stats.b1.mismatch).toBe(0);
    expect(stats.b1.match).toBe(1);
  });

  it('기록이 없으면 계획 시간을 바우처와 비교한다 — 다르면 mismatch', () => {
    const stats = computeDiscrepancies(makeCtx({
      plansByDate: new Map([[MON, [groupPlan(MON, '오전', '미술', '09:30', '12:00')]]]),
      vouchers: [monVoucher(120)],
    }));
    expect(stats.b1.mismatch).toBe(1);
    expect(stats.b1.mismatchDates).toEqual([MON]);
  });

  it('송영 결제 취소(금액 다른 취소)는 방과후활동 정상결제 시간을 깎지 않는다', () => {
    // 실데이터 회귀(2026-06-26): 정상결제 6.5h(390분) + 승인취소 0.5h(30분, 송영 취소).
    // 취소 행은 제외만 → 6.5h. 활동기록 6.5h(09:30~16:00)와 일치.
    // 부호 반전 합산이면 390-30=360분(6.0h)이 되어 거짓 시간다름이 발생했다.
    const stats = computeDiscrepancies(makeCtx({
      plansByDate: new Map([[MON, [groupPlan(MON, '오후1', '체육', '09:30', '16:00')]]]),
      recordsByDate: new Map([[MON, [rec(MON, '오후1', '체육', { startTime: '09:30', endTime: '16:00' })]]]),
      vouchers: [
        { beneficiaryName: '홍길동', paymentType: '정상결제', serviceType: '방과후활동', startTime: `${MON} 09:30`, approvedAt: `${MON} 09:54:00`, totalMinutes: 390 },
        { beneficiaryName: '홍길동', paymentType: '승인취소', serviceType: '방과후활동', startTime: `${MON} 09:30`, approvedAt: `${MON} 16:14:00`, totalMinutes: 30 },
      ],
    }));
    expect(stats.b1.mismatch).toBe(0);
    expect(stats.b1.match).toBe(1);
  });

  it('기록은 있는데 그날 결제가 0이면 시간다름이 아니라 결제누락만 잡는다', () => {
    // 결제는 6/5(활동 없음)에만 존재 → 6/8은 비교 대상 결제가 없음
    const stats = computeDiscrepancies(makeCtx({
      plansByDate: new Map([[MON, [groupPlan(MON, '오전', '미술', '09:30', '12:00')]]]),
      recordsByDate: new Map([[MON, [rec(MON, '오전', '미술')]]]),
      vouchers: [{
        beneficiaryName: '홍길동', paymentType: '정상결제', serviceType: '방과후활동',
        startTime: '2026-06-05 09:30', approvedAt: '2026-06-05 17:00:00', totalMinutes: 150,
      }],
    }));
    expect(stats.b1.mismatch).toBe(0);
    expect(stats.b1.missingVoucher).toBe(1);
    expect(stats.b1.match).toBe(0); // 결제누락 일은 match 에도 넣지 않는다
  });
});

describe('computeDiscrepancies — 계획미비(missingPlan)', () => {
  it('비자동 슬롯에 계획·기록 프로그램이 모두 없으면 계획미비', () => {
    const stats = computeDiscrepancies(makeCtx({
      recordsByDate: new Map([[MON, [rec(MON, '오전', '', { startTime: '09:30', endTime: '12:00' })]]]),
    }));
    expect(stats.b1.missingPlan).toBe(1);
    expect(stats.b1.firstMissingPlanDate).toBe(MON);
    expect(stats.b1.missingPlanDates).toEqual([MON]);
  });

  it('자동 슬롯(점심·송영)만 활동이 있고 비자동 슬롯 계획이 없으면 계획미비', () => {
    const stats = computeDiscrepancies(makeCtx({
      recordsByDate: new Map([[MON, [rec(MON, '점심', '점심식사', { startTime: '12:00', endTime: '13:00' })]]]),
    }));
    expect(stats.b1.missingPlan).toBe(1);
  });

  it('비자동 슬롯에 기록(프로그램 포함)만 있고 계획이 없으면 계획미비다 (정책: 계획 없이 기록만 = 빨강)', () => {
    // 2026-06 정책 변경: 템플릿 슬롯에 기록 프로그램이 있어도 해당 슬롯에 계획(group/개별 plan)이
    // 없으면 계획미비(빨강)로 본다. off-template 요일의 '기록만 있으면 빨강'과 동일 기준.
    const stats = computeDiscrepancies(makeCtx({
      recordsByDate: new Map([[MON, [rec(MON, '오전', '미술', { startTime: '09:30', endTime: '12:00' })]]]),
    }));
    expect(stats.b1.missingPlan).toBe(1);
    expect(stats.b1.missingPlanDates).toEqual([MON]);
  });

  it('미이용(hidden) 프로그램 슬롯이라도 비자동 슬롯 계획이 있으면 계획미비가 아니다 (송영만 이용한 날)', () => {
    // 실사례(2026-01 정민지 반 장유진): 병원진료로 프로그램은 미이용(hidden)이고 송영만 완료 기록.
    // 계획(토탈공예/이색카페)은 존재하므로 계획미비가 아니어야 한다.
    // 과거엔 hidden 슬롯을 조기 return 해 hasNonAutoSlot 이 안 잡혀 거짓 계획미비가 떴다.
    const stats = computeDiscrepancies(makeCtx({
      plansByDate: new Map([[MON, [
        groupPlan(MON, '오전송영', '송영서비스', '09:00', '09:30'),
        groupPlan(MON, '오전', '토탈공예', '09:30', '12:00'),
        groupPlan(MON, '오후1', '이색카페', '13:00', '17:30'),
        groupPlan(MON, '오후송영', '송영서비스', '17:30', '18:00'),
      ]]]),
      recordsByDate: new Map([[MON, [
        rec(MON, '오전송영', '송영', { startTime: '09:00', endTime: '09:30' }),
        rec(MON, '오전', '토탈공예', { status: 'hidden' }),
        rec(MON, '오후1', '이색카페', { status: 'hidden' }),
        rec(MON, '오후송영', '송영', { startTime: '17:30', endTime: '18:00' }),
      ]]]),
    }));
    expect(stats.b1.missingPlan).toBe(0);
  });

  it('비자동 슬롯에 계획이 있고 기록 프로그램이 다르면 계획미비가 아니다', () => {
    const stats = computeDiscrepancies(makeCtx({
      plansByDate: new Map([[MON, [groupPlan(MON, '오전', '미술', '09:30', '12:00')]]]),
      recordsByDate: new Map([[MON, [rec(MON, '오전', '체육', { startTime: '09:30', endTime: '12:00' })]]]),
    }));
    expect(stats.b1.missingPlan).toBe(0);
  });
});

describe('computeDiscrepancies — 계획틀에 없는 요일(off-template)', () => {
  // 요일별 계획틀에 목요일이 설정돼 있지 않으면 getSlotsForDate(목)이 빈 배열 → 템플릿 슬롯 루프가
  // 돌지 않는다. 이때 기록만 있으면 계획미비 유지, 임의 슬롯 계획을 입력하면 해소되어야 한다.
  const THU = '2026-06-11'; // 목요일 — 아래 템플릿에 미설정
  const offTemplate = {
    id: 'tmpl-mon', orgId: 'o1', label: '월요일만',
    slots: [],
    slotsByWeekday: { 1: [{ id: 's1', name: '오전', startTime: '09:30', endTime: '12:00' }] },
    createdAt: '', updatedAt: '',
  };
  const offCtx = (over: Record<string, unknown> = {}) => makeCtx({
    daysInMonth: [new Date(`${THU}T00:00:00`)],
    dailyPlanTemplatesData: [offTemplate],
    monthlyActivities: [{ beneficiaryId: 'b1', dailyPlanTemplateId: 'tmpl-mon' }],
    ...over,
  });

  it('계획틀에 없는 요일에 기록만 있으면(계획 없음) 계획미비를 유지한다', () => {
    const stats = computeDiscrepancies(offCtx({
      recordsByDate: new Map([[THU, [rec(THU, '나들이', '나들이체험', { startTime: '10:00', endTime: '17:00' })]]]),
    }));
    expect(stats.b1.missingPlan).toBe(1);
    expect(stats.b1.missingPlanDates).toEqual([THU]);
  });

  it('계획틀에 없는 요일에 계획(프로그램+시간)을 입력하면 계획미비가 해소된다', () => {
    const stats = computeDiscrepancies(offCtx({
      plansByDate: new Map([[THU, [groupPlan(THU, '나들이', '나들이체험', '10:00', '17:00')]]]),
      recordsByDate: new Map([[THU, [rec(THU, '나들이', '나들이체험', { startTime: '10:00', endTime: '17:00' })]]]),
    }));
    expect(stats.b1.missingPlan).toBe(0);
    expect(stats.b1.missingPlanDates).toEqual([]);
  });
});

describe('computeDiscrepancies — 결제누락(missingVoucher)', () => {
  const planAndRecord = {
    plansByDate: new Map([[MON, [groupPlan(MON, '오전', '미술', '09:30', '12:00')]]]),
    recordsByDate: new Map([[MON, [rec(MON, '오전', '미술')]]]),
  };
  const voucher = (over: Record<string, unknown> = {}) => ({
    beneficiaryName: '홍길동', paymentType: '정상결제', serviceType: '방과후활동',
    startTime: `${MON} 09:30`, approvedAt: `${MON} 17:00:00`, totalMinutes: 150, ...over,
  });

  it('바우처 미업로드(빈 배열)면 결제누락 점검을 하지 않는다', () => {
    const stats = computeDiscrepancies(makeCtx({ ...planAndRecord, vouchers: [] }));
    expect(stats.b1.missingVoucher).toBe(0);
  });

  it('바우처가 업로드됐는데 활동일에 결제가 없으면 결제누락', () => {
    // 결제는 6/5(활동 없음)에만 존재 → 6/8 활동은 결제누락 + 6/5 결제는 일지누락
    const stats = computeDiscrepancies(makeCtx({
      ...planAndRecord,
      vouchers: [voucher({ startTime: '2026-06-05 09:30', approvedAt: '2026-06-05 17:00:00' })],
    }));
    expect(stats.b1.missingVoucher).toBe(1);
    expect(stats.b1.firstMissingVoucherDate).toBe(MON);
    expect(stats.b1.missingRecord).toBe(1); // 역대조: 6/5 결제만 있는 날
  });

  it('활동일 결제가 취소만 되고 재결제가 없으면 결제누락으로 잡는다 (시간다름 검사는 제외)', () => {
    // 취소 행 = 원결제 행 자체(양수, 결제구분만 취소). 재결제 행이 없으면 그날 결제는 0.
    const stats = computeDiscrepancies(makeCtx({
      ...planAndRecord,
      vouchers: [voucher({ paymentType: '승인취소' })],
    }));
    expect(stats.b1.missingVoucher).toBe(1);
    expect(stats.b1.mismatch).toBe(0);
  });

  it('실사례(2026-03-28): 승인취소 뒤 같은 시간으로 소급결제하면 결제누락이 아니다', () => {
    // 운영 데이터 형태 그대로(이름만 바꿈): 원결제가 승인취소로 바뀌고(양수 480분), 4분 뒤
    // 같은 시작·종료시간으로 소급결제 480분, 이어서 인정결제 450분. 짝짓기 규칙은 취소 480분과
    // 소급 480분을 짝지어 둘 다 지워 0분 → 거짓 '결제누락'이었다.
    const SAT_0328 = '2026-03-28';
    const stats = computeDiscrepancies(makeCtx({
      daysInMonth: [new Date(`${SAT_0328}T00:00:00`)],
      today: new Date('2026-04-01T00:00:00'),
      plansByDate: new Map([[SAT_0328, [groupPlan(SAT_0328, '오후1', '체육', '09:00', '17:00')]]]),
      recordsByDate: new Map([[SAT_0328, [rec(SAT_0328, '오후1', '체육', { startTime: '09:00', endTime: '17:00' })]]]),
      vouchers: [
        { beneficiaryName: '홍길동', paymentType: '승인취소', serviceType: '방과후활동서비스', approvedAt: '2026-03-28 16:56:58', startTime: '03-28 09:05', endTime: '03-28 16:55', amount: 138160, totalMinutes: 0, usedHours: 8 },
        { beneficiaryName: '홍길동', paymentType: '소급결제', serviceType: '방과후활동서비스', approvedAt: '2026-03-28 17:01:04', startTime: '03-28 09:05', endTime: '03-28 16:55', amount: 138160, totalMinutes: 0, usedHours: 8 },
        { beneficiaryName: '홍길동', paymentType: '정상결제', serviceType: '인정결제', approvedAt: '2026-03-28 17:01:17', startTime: '03-28 17:01', endTime: '03-28 17:01', amount: 129530, totalMinutes: 0, usedHours: 7.5 },
      ],
    }));
    expect(stats.b1.missingVoucher).toBe(0);
    expect(stats.b1.mismatch).toBe(0);
    expect(stats.b1.match).toBe(1);
  });

  it('바우처 이용자명의 공백은 무시하고 매칭한다', () => {
    const stats = computeDiscrepancies(makeCtx({
      ...planAndRecord,
      vouchers: [voucher({ beneficiaryName: '홍 길 동' })],
    }));
    expect(stats.b1.missingVoucher).toBe(0);
  });

  it('미등록 이용자의 결제는 무시한다(크래시 없음)', () => {
    const stats = computeDiscrepancies(makeCtx({
      ...planAndRecord,
      vouchers: [voucher({ beneficiaryName: '김모름' })],
    }));
    expect(stats.b1.missingRecord).toBe(0);
    expect(stats.b1.missingVoucher).toBe(1); // b1 의 활동일엔 결제가 없으므로
  });
});

describe('computeDiscrepancies — 결제누락: 계획만 있는 날 포함 (2026-06 확장)', () => {
  // 바우처 업로드 달에서는 완료 기록이 없어 계획만 있는 날도 결제가 없으면 결제누락으로 잡는다.
  // (미리보기 양식엔 계획이 기록 자리에 표시되므로 시간다름과 동일하게 빨강 강조 — 81행의
  //  '일지 미작성 원칙'은 바우처 미업로드 달에 한해 유지된다.)
  const otherDayVoucher = {
    beneficiaryName: '홍길동', paymentType: '정상결제', serviceType: '방과후활동',
    startTime: '2026-06-05 09:30', approvedAt: '2026-06-05 17:00:00', totalMinutes: 150,
  };

  it('계획만 있고 완료 기록이 없어도 그날 결제가 없으면 결제누락으로 잡고 issueDates 에 넣는다', () => {
    const stats = computeDiscrepancies(makeCtx({
      plansByDate: new Map([[MON, [groupPlan(MON, '오전', '미술', '09:30', '12:00')]]]),
      vouchers: [otherDayVoucher],
    }));
    expect(stats.b1.missingVoucher).toBe(1);
    expect(stats.b1.missingVoucherDates).toEqual([MON]);
    expect(stats.b1.issueDates).toContain(MON);
    expect(stats.b1.match).toBe(0); // 결제누락 일은 match 에 넣지 않는다
  });

  it('결석으로 등록된 날은 계획이 있어도 결제누락으로 잡지 않는다', () => {
    const stats = computeDiscrepancies(makeCtx({
      plansByDate: new Map([[MON, [groupPlan(MON, '오전', '미술', '09:30', '12:00')]]]),
      recordsByDate: new Map([[MON, [rec(MON, '', '', { status: 'absent', specialNote: '병원' })]]]),
      vouchers: [otherDayVoucher],
    }));
    expect(stats.b1.missingVoucher).toBe(0);
    expect(stats.b1.issueDates).not.toContain(MON);
  });

  it('오늘 이후 미래 날짜는 계획이 있어도 결제누락으로 잡지 않는다', () => {
    const FUTURE = '2026-06-22'; // 월요일
    const stats = computeDiscrepancies(makeCtx({
      daysInMonth: [new Date(`${FUTURE}T00:00:00`)],
      plansByDate: new Map([[FUTURE, [groupPlan(FUTURE, '오전', '미술', '09:30', '12:00')]]]),
      vouchers: [otherDayVoucher],
      today: new Date('2026-06-15T00:00:00'),
    }));
    expect(stats.b1.missingVoucher).toBe(0);
  });
});

describe('computeDiscrepancies — 월 경계', () => {
  it('전월 서비스일자 결제는 이번 달 일지누락으로 잡지 않는다', () => {
    const stats = computeDiscrepancies(makeCtx({
      vouchers: [{
        beneficiaryName: '홍길동', paymentType: '정상결제', serviceType: '방과후활동',
        startTime: '2026-05-29 09:30', approvedAt: '2026-05-29 17:00:00', totalMinutes: 150,
      }],
    }));
    expect(stats.b1.missingRecord).toBe(0);
    expect(stats.b1.missingRecordDates).toEqual([]);
  });
});

describe('computeDiscrepancies — 부동소수점 허용오차 비교 (2026-06 수정)', () => {
  it('결제 50분을 10분×5조각 기록으로 나눠도 합이 같으면 match 로 처리한다', () => {
    // 과거 버그: `diff === 0` 직접 비교라서 수학적으로 동일한 시간(50/60h)도
    // 누적 가산 순서에 따른 1ULP(≈1.1e-16) 오차로 거짓 불일치가 발생했다.
    // 예: 50/60 = 0.8333333333333334 vs (10/60)×5 누적 = 0.8333333333333333
    // 현재는 30초(1/120h) 허용오차 비교로 수정됨 — 이 테스트가 회귀를 방지한다.
    const pieces = [0, 1, 2, 3, 4].map(i => ({
      id: `piece-${i}`, beneficiaryId: 'b1', date: MON,
      timeSlot: i === 0 ? '오전' : `조각${i}`,
      startTime: `09:${String(i * 10).padStart(2, '0')}`,
      endTime: `09:${String((i + 1) * 10).padStart(2, '0')}`,
      programCategory: '미술', status: 'completed',
    }));
    const stats = computeDiscrepancies(makeCtx({
      plansByDate: new Map([[MON, [groupPlan(MON, '오전', '미술', '09:00', '09:50')]]]),
      recordsByDate: new Map([[MON, pieces]]),
      vouchers: [{
        beneficiaryName: '홍길동', paymentType: '정상결제', serviceType: '방과후활동',
        startTime: `${MON} 09:00`, approvedAt: `${MON} 17:00:00`, totalMinutes: 50,
      }],
    }));
    expect(stats.b1.mismatch).toBe(0);
    expect(stats.b1.match).toBe(1);
  });
});

describe('computeVoucherHours — 결제구분/서비스구분 조합 경계', () => {
  const v = (over: Record<string, unknown>) => ({
    paymentType: '정상결제', serviceType: '방과후활동', totalMinutes: 360, ...over,
  }) as any;

  it('정상결제 + 인정결제는 상쇄되어 0 이 된다', () => {
    expect(computeVoucherHours(v({ serviceType: '인정결제' }))).toBe(0);
  });

  it('승인취소 + 인정결제도 0 — 취소 행은 제외만 하므로 이중 차감이 없다', () => {
    expect(computeVoucherHours(v({ paymentType: '승인취소', serviceType: '인정결제' }))).toBe(0);
  });

  it('음수 totalMinutes 는 절대값으로 환산한다', () => {
    expect(computeVoucherHours(v({ totalMinutes: -360 }))).toBe(6);
  });

  it('totalMinutes·usedHours 둘 다 없으면 0', () => {
    expect(computeVoucherHours(v({ totalMinutes: 0, usedHours: undefined }))).toBe(0);
  });

  it('알 수 없는 결제구분은 가산도 차감도 하지 않는다', () => {
    expect(computeVoucherHours(v({ paymentType: '환불' }))).toBe(0);
  });
});

describe('computeVoucherComparisonHours — 하루치 대조 시간(취소 행 제외, 짝짓기 없음)', () => {
  const v = (paymentType: string, totalMinutes: number, serviceType = '방과후활동') =>
    ({ paymentType, serviceType, totalMinutes }) as any;

  it('송영 결제 취소는 제외만 — 정상 390 + 취소 30 = 6.5h', () => {
    expect(computeVoucherComparisonHours([v('정상결제', 390), v('승인취소', 30)])).toBeCloseTo(6.5, 5);
  });

  it('취소 후 같은 시간으로 재결제 — 취소 420 + 소급 420 = 7h (짝지어 둘 다 지우지 않는다)', () => {
    expect(computeVoucherComparisonHours([v('승인취소', 420), v('소급결제', 420)])).toBe(7);
  });

  it('취소 후 다른 시간으로 재결제 — 취소 420 + 정상 390 = 6.5h', () => {
    expect(computeVoucherComparisonHours([v('승인취소', 420), v('정상결제', 390)])).toBeCloseTo(6.5, 5);
  });

  it('매입취소도 승인취소와 같이 제외한다', () => {
    expect(computeVoucherComparisonHours([v('매입취소', 420), v('정상결제', 390)])).toBeCloseTo(6.5, 5);
  });

  it('인정결제 정상결제는 0 으로 상쇄(기존 부호 동작 보존)', () => {
    expect(computeVoucherComparisonHours([v('정상결제', 360, '인정결제')])).toBe(0);
  });

  it('취소만 있으면 0 (음수로 내려가지 않음)', () => {
    expect(computeVoucherComparisonHours([v('승인취소', 30)])).toBe(0);
  });

  it('usedHours 부동소수점(10분=10/60h)은 정수 분으로 반올림해 더한다', () => {
    // usedHours 10/60 × 60 = 9.999… → 10분. 6건이면 정확히 1시간.
    const row = { paymentType: '정상결제', serviceType: '방과후활동', totalMinutes: 0, usedHours: 10 / 60 } as any;
    expect(computeVoucherComparisonHours([row, row, row, row, row, row])).toBe(1);
  });
});
