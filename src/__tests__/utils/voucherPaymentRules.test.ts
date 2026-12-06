/**
 * voucherPaymentRules — 바우처 결제 합산·중복 판정 공통 규칙 (ADR-0011).
 *
 * 실데이터 근거(2026-10-09 운영 전수 진단, 623건):
 *  - 취소 행 1건: 금액·시간 모두 양수, 같은 승인일시의 정상/소급결제 0건(= 원결제 행 자체),
 *    4분 뒤 같은 시작·종료시간의 소급결제 1건(재결제).
 *  - 인정결제(serviceType) 20건은 모두 결제구분 '정상결제'.
 */
import { describe, it, expect } from 'vitest';
import {
  voucherContribution,
  sumVoucherContribution,
  voucherFingerprint,
  voucherMinutes,
  selectNewVoucherRows,
  isCancelledVoucherPayment,
} from '../../utils/voucherPaymentRules';

// 2026-03-28 운영 사례 형태 그대로(이름만 바꿈) — 저장 형상(VoucherRow: usedHours 시간 단위)
const CANCELLED = { paymentType: '승인취소', serviceType: '방과후활동서비스', approvedAt: '2026-03-28 16:56:58', startTime: '03-28 09:05', endTime: '03-28 16:55', amount: 138160, usedHours: 8, beneficiaryName: '홍길동' };
const REPAID = { paymentType: '소급결제', serviceType: '방과후활동서비스', approvedAt: '2026-03-28 17:01:04', startTime: '03-28 09:05', endTime: '03-28 16:55', amount: 138160, usedHours: 8, beneficiaryName: '홍길동' };
const ACKNOWLEDGED = { paymentType: '정상결제', serviceType: '인정결제', approvedAt: '2026-03-28 17:01:17', startTime: '03-28 17:01', endTime: '03-28 17:01', amount: 129530, usedHours: 7.5, beneficiaryName: '홍길동' };

describe('voucherContribution — 합산 규칙', () => {
  it('정상결제·소급결제는 시간·금액을 그대로 더한다', () => {
    expect(voucherContribution({ paymentType: '정상결제', totalMinutes: 390, amount: 100 })).toEqual({ minutes: 390, amount: 100 });
    expect(voucherContribution(REPAID)).toEqual({ minutes: 480, amount: 138160 });
  });

  it('승인취소·매입취소는 제외만 한다(0) — 부호를 뒤집어 빼지 않는다', () => {
    expect(voucherContribution(CANCELLED)).toEqual({ minutes: 0, amount: 0 });
    expect(voucherContribution({ ...CANCELLED, paymentType: '매입취소' })).toEqual({ minutes: 0, amount: 0 });
  });

  it('인정결제(serviceType)는 0 — 기존 통계 규칙 유지', () => {
    expect(voucherContribution(ACKNOWLEDGED)).toEqual({ minutes: 0, amount: 0 });
  });

  it('알 수 없는 결제구분은 0', () => {
    expect(voucherContribution({ paymentType: '', totalMinutes: 60, amount: 1 })).toEqual({ minutes: 0, amount: 0 });
  });

  it('실사례(2026-03-28) 하루 합계 = 재결제 1건만: 480분·138,160원', () => {
    expect(sumVoucherContribution([CANCELLED, REPAID, ACKNOWLEDGED])).toEqual({ minutes: 480, amount: 138160 });
  });
});

describe('isCancelledVoucherPayment', () => {
  it('승인취소·매입취소는 취소, 정상·소급결제는 아님', () => {
    expect(isCancelledVoucherPayment('승인취소')).toBe(true);
    expect(isCancelledVoucherPayment('매입취소')).toBe(true);
    expect(isCancelledVoucherPayment('정상결제')).toBe(false);
    expect(isCancelledVoucherPayment(undefined)).toBe(false);
  });
});

describe('voucherMinutes', () => {
  it('totalMinutes(분)를 우선하고, 없으면 usedHours(시간)×60 을 정수 분으로', () => {
    expect(voucherMinutes({ totalMinutes: 480, usedHours: 1 })).toBe(480);
    expect(voucherMinutes({ usedHours: 7.5 })).toBe(450);
    expect(voucherMinutes({ usedHours: 10 / 60 })).toBe(10);
    expect(voucherMinutes({})).toBe(0);
  });
});

describe('voucherFingerprint — 결제 내용 지문', () => {
  it('업로드 메타(id·orgId·yearMonth·uploadedBy·createdAt·uploadedAt)와 순번은 무시한다', () => {
    const a = { ...REPAID, seq: 3, orgId: 'o', yearMonth: '2026-03', uploadedBy: '갑', createdAt: 1 };
    const b = { ...REPAID, seq: 8, orgId: 'o', yearMonth: '2026-04', uploadedBy: '을', uploadedAt: 2 };
    expect(voucherFingerprint(a)).toBe(voucherFingerprint(b));
    expect(voucherFingerprint(a, { includeSeq: true })).not.toBe(voucherFingerprint(b, { includeSeq: true }));
  });

  it('레거시(정본 스키마) 필드명으로 저장된 문서와 현행 형상이 같은 지문을 낸다', () => {
    const current = { ...REPAID, providerName: '김제공', targetPersonnel: '1인', retroactiveReason: '사유' };
    const legacy = {
      approvedAt: REPAID.approvedAt, paymentType: REPAID.paymentType, beneficiaryName: '홍 길동',
      staffName: '김제공', headcount: '1인', amount: 138160, totalMinutes: 480,
      startTime: REPAID.startTime, endTime: REPAID.endTime, retroReason: '사유', serviceType: '사업유형값',
    };
    expect(voucherFingerprint(current)).toBe(voucherFingerprint(legacy));
  });

  it('원결제가 승인취소로 바뀐 행과 재결제 행은 서로 다른 결제다', () => {
    expect(voucherFingerprint(CANCELLED)).not.toBe(voucherFingerprint(REPAID));
  });
});

describe('selectNewVoucherRows — 개수 기준 중복 판정', () => {
  it('저장된 것 1개, 파일 안 같은 행 2개 → 1개만 새 결제', () => {
    const { fresh, duplicates } = selectNewVoucherRows([REPAID], [{ ...REPAID, seq: 1 }, { ...REPAID, seq: 2 }]);
    expect(fresh).toHaveLength(1);
    expect(duplicates).toHaveLength(1);
  });

  it('기간이 겹치는 파일: 겹치는 행만 건너뛴다', () => {
    const { fresh, duplicates } = selectNewVoucherRows([CANCELLED, REPAID], [CANCELLED, REPAID, ACKNOWLEDGED]);
    expect(fresh).toEqual([ACKNOWLEDGED]);
    expect(duplicates).toHaveLength(2);
  });

  it('저장된 것이 없으면 전부 새 결제(파일 안 같은 행도 그대로)', () => {
    const { fresh } = selectNewVoucherRows([], [REPAID, REPAID]);
    expect(fresh).toHaveLength(2);
  });
});
