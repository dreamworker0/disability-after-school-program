/**
 * 인정결제 기준(결제율 임계) 이력 선정 로직 단위 테스트.
 *
 * 검증 포인트:
 *  - effectiveFrom <= ym 중 가장 최근 설정을 고른다(시비/cityHoursSettings 와 동일 규칙)
 *  - 적용 가능한 이력이 없으면 null / 빈 배열
 *  - tiers 는 비율 오름차순으로 정렬되어 반환된다
 */
import { describe, it, expect } from 'vitest';
import {
  getApplicableThresholdSetting,
  getApplicableTiers,
  getEffectiveTiers,
  DEFAULT_PAYMENT_THRESHOLD_TIERS,
  type PaymentThresholdSetting,
} from '../../types/paymentThresholdSetting';

const s = (id: string, effectiveFrom: string, tiers: { label: string; ratio: number }[]): PaymentThresholdSetting => ({
  id,
  effectiveFrom,
  tiers,
});

// 일부러 effectiveFrom 내림차순(저장 조회 순서)으로 둔다.
const settings: PaymentThresholdSetting[] = [
  s('b', '2026-06', [{ label: '2차', ratio: 90 }, { label: '1차', ratio: 80 }]),
  s('a', '2026-01', [{ label: '기준', ratio: 70 }]),
];

describe('getApplicableThresholdSetting — 효력월 기준 선정', () => {
  it('해당 월 이하의 가장 최근 설정을 고른다', () => {
    expect(getApplicableThresholdSetting(settings, '2026-07')?.id).toBe('b');
    expect(getApplicableThresholdSetting(settings, '2026-06')?.id).toBe('b');
    expect(getApplicableThresholdSetting(settings, '2026-05')?.id).toBe('a');
  });

  it('적용 가능한 이력이 없으면 null', () => {
    expect(getApplicableThresholdSetting(settings, '2025-12')).toBeNull();
    expect(getApplicableThresholdSetting([], '2026-06')).toBeNull();
  });
});

describe('getApplicableTiers — 단계 비율 오름차순', () => {
  it('적용 설정의 단계를 비율 오름차순으로 반환한다', () => {
    expect(getApplicableTiers(settings, '2026-06').map(t => t.ratio)).toEqual([80, 90]);
  });

  it('적용 설정이 없으면 빈 배열', () => {
    expect(getApplicableTiers(settings, '2025-01')).toEqual([]);
  });
});

describe('getEffectiveTiers — 기준 미설정 달 기본 80% 폴백', () => {
  it('저장된 기준이 있으면 그 단계를 반환한다', () => {
    expect(getEffectiveTiers(settings, '2026-06').map(t => t.ratio)).toEqual([80, 90]);
  });

  it('적용 가능한 기준이 없으면 시스템 기본값(80%)을 반환한다', () => {
    expect(getEffectiveTiers(settings, '2025-01')).toEqual(DEFAULT_PAYMENT_THRESHOLD_TIERS);
    expect(getEffectiveTiers([], '2026-06')).toEqual([{ label: '인정결제 기준', ratio: 80 }]);
  });
});
