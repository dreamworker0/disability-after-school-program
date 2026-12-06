/**
 * computeVoucherAmount · aggregateBeneficiarySettlement — 당사자별 누적 결제 현황 단위 테스트.
 *
 * 검증 포인트:
 *  - 결제구분 규칙: 정상/소급 +, 승인/매입취소 제외(0), 인정결제 0 (금액은 절댓값 기준, ADR-0011)
 *  - 대상자명 공백 차이는 같은 당사자로 묶고, 표시는 첫 등장 원본 이름
 *  - 이름 없는 결제는 제외
 *  - 환산시간은 소수 1자리 반올림, 총금액 내림차순 정렬
 */
import { describe, it, expect } from 'vitest';
import {
  computeVoucherAmount,
  aggregateBeneficiarySettlement,
} from '../../../hooks/monthlyActivityReport/monthlyReportCalculations';
import { VoucherPaymentSchema, type VoucherPayment } from '../../../types/voucherPayment';

function voucher(partial: Partial<VoucherPayment>): VoucherPayment {
  return VoucherPaymentSchema.parse({ paymentType: '정상결제', ...partial });
}

describe('computeVoucherAmount', () => {
  it('정상결제·소급결제는 금액을 더한다', () => {
    expect(computeVoucherAmount(voucher({ paymentType: '정상결제', amount: 10000 }))).toBe(10000);
    expect(computeVoucherAmount(voucher({ paymentType: '소급결제', amount: 5000 }))).toBe(5000);
  });

  it('승인취소·매입취소는 금액에서 제외한다(0) — 빼지 않는다', () => {
    expect(computeVoucherAmount(voucher({ paymentType: '승인취소', amount: 10000 }))).toBe(0);
    expect(computeVoucherAmount(voucher({ paymentType: '매입취소', amount: -3000 }))).toBe(0);
  });

  it('음수로 저장된 정상결제도 절댓값으로 더한다', () => {
    expect(computeVoucherAmount(voucher({ paymentType: '정상결제', amount: -3000 }))).toBe(3000);
  });

  it('인정결제는 0 (취소된 인정결제도 0 — 이중 차감 없음)', () => {
    expect(computeVoucherAmount(voucher({ paymentType: '정상결제', serviceType: '인정결제', amount: 8000 }))).toBe(0);
    expect(computeVoucherAmount(voucher({ paymentType: '승인취소', serviceType: '인정결제', amount: 8000 }))).toBe(0);
  });

  it('알 수 없는 결제구분·금액 없음은 0', () => {
    expect(computeVoucherAmount(voucher({ paymentType: '기타', amount: 10000 }))).toBe(0);
    expect(computeVoucherAmount(voucher({ amount: 0 }))).toBe(0);
  });
});

describe('aggregateBeneficiarySettlement', () => {
  it('당사자별로 합산하고 취소 행은 제외만 한다 — 취소 후 재결제는 한 번만 잡힌다', () => {
    const result = aggregateBeneficiarySettlement([
      voucher({ beneficiaryName: '홍길동', totalMinutes: 120, amount: 20000 }),
      // 취소 행 = 원결제 행 자체(양수) + 같은 시간으로 다시 결제한 소급결제
      voucher({ beneficiaryName: '홍길동', paymentType: '승인취소', totalMinutes: 60, amount: 10000 }),
      voucher({ beneficiaryName: '홍길동', paymentType: '소급결제', totalMinutes: 60, amount: 10000 }),
    ]);
    expect(result).toEqual([{ beneficiaryName: '홍길동', convertedHours: 3, totalAmount: 30000 }]);
  });

  it('실사례(2026-03-28): 승인취소 480분 + 같은 시간 소급결제 480분 + 인정결제 450분 → 8시간·138,160원', () => {
    // 운영 데이터 형태 그대로(이름만 바꿈). 부호 반전이면 0시간·0원이 됐다.
    const result = aggregateBeneficiarySettlement([
      voucher({ beneficiaryName: '심청', paymentType: '승인취소', serviceType: '방과후활동서비스', approvedAt: '2026-03-28 16:56:58', startTime: '03-28 09:05', endTime: '03-28 16:55', amount: 138160, totalMinutes: 0, usedHours: 8 }),
      voucher({ beneficiaryName: '심청', paymentType: '소급결제', serviceType: '방과후활동서비스', approvedAt: '2026-03-28 17:01:04', startTime: '03-28 09:05', endTime: '03-28 16:55', amount: 138160, totalMinutes: 0, usedHours: 8 }),
      voucher({ beneficiaryName: '심청', paymentType: '정상결제', serviceType: '인정결제', approvedAt: '2026-03-28 17:01:17', startTime: '03-28 17:01', endTime: '03-28 17:01', amount: 129530, totalMinutes: 0, usedHours: 7.5 }),
    ]);
    expect(result).toEqual([{ beneficiaryName: '심청', convertedHours: 8, totalAmount: 138160 }]);
  });

  it('이름의 공백 차이는 같은 당사자로 묶고 첫 등장 이름을 표시한다', () => {
    const result = aggregateBeneficiarySettlement([
      voucher({ beneficiaryName: '홍 길동', totalMinutes: 60, amount: 1000 }),
      voucher({ beneficiaryName: '홍길동 ', totalMinutes: 60, amount: 1000 }),
    ]);
    expect(result).toHaveLength(1);
    expect(result[0].beneficiaryName).toBe('홍 길동');
    expect(result[0].totalAmount).toBe(2000);
  });

  it('대상자명이 비어 있으면 제외한다', () => {
    const result = aggregateBeneficiarySettlement([
      voucher({ beneficiaryName: '', amount: 1000 }),
      voucher({ beneficiaryName: '   ', amount: 1000 }),
    ]);
    expect(result).toEqual([]);
  });

  it('환산시간은 소수 1자리로 반올림한다', () => {
    // 50분 = 0.8333…h → 0.8
    const [row] = aggregateBeneficiarySettlement([
      voucher({ beneficiaryName: '김철수', totalMinutes: 50, amount: 1000 }),
    ]);
    expect(row.convertedHours).toBe(0.8);
  });

  it('총금액 내림차순으로 정렬한다', () => {
    const result = aggregateBeneficiarySettlement([
      voucher({ beneficiaryName: 'A', amount: 1000 }),
      voucher({ beneficiaryName: 'B', amount: 30000 }),
      voucher({ beneficiaryName: 'C', amount: 5000 }),
    ]);
    expect(result.map(r => r.beneficiaryName)).toEqual(['B', 'C', 'A']);
  });

  it('구버전 usedHours 필드도 시간으로 환산한다', () => {
    const [row] = aggregateBeneficiarySettlement([
      voucher({ beneficiaryName: '이영희', totalMinutes: 0, usedHours: 1.5, amount: 1000 }),
    ]);
    expect(row.convertedHours).toBe(1.5);
  });
});
