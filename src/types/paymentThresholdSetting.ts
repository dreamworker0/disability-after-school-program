/**
 * 인정결제 기준(결제율 임계) 이력 타입 정의
 * organizations/{orgId}/paymentThresholdSettings/{settingId}
 *
 * 인정결제(20%)를 하려면 총 수급시간(기준시간)의 일정 비율(예: 80%)이 먼저 결제되어
 * 있어야 한다. 그 기준 비율은 기관마다 다르고 시기별로 바뀔 수 있어, 시비 기본 시간
 * 이력(cityHoursSettings)과 동일하게 effectiveFrom 기반 이력으로 관리한다.
 * 한 시점에 단계가 여러 개(예: 1차 80%, 2차 90%)일 수 있어 tiers 배열로 담는다.
 */
import { z } from 'zod';
import { dateStringOrTimestamp } from '../schemas/common';

/** 인정결제 기준 단계 1개 (이름 + 비율%) */
export const PaymentThresholdTierSchema = z.object({
    /** 단계 이름 (예: '1차 인정', '2차 인정') */
    label: z.string().catch(''),
    /** 기준 비율 (%) — 총 수급시간 대비. 예: 80 */
    ratio: z.coerce.number().catch(0),
});
export type PaymentThresholdTier = z.infer<typeof PaymentThresholdTierSchema>;

/** 읽기(fromDoc) 안전 파싱용 — 모든 필드에 .catch 폴백을 두어 렌더 크래시를 방지한다. */
export const PaymentThresholdSettingSchema = z.object({
    id: z.string().catch(''),
    /** 적용 시작 월 (YYYY-MM 형식) */
    effectiveFrom: z.string().catch(''),
    /** 기준 단계 목록 (비율 오름차순 권장) */
    tiers: z.array(PaymentThresholdTierSchema).catch([]),
    createdAt: dateStringOrTimestamp.optional().catch(undefined),
    updatedAt: dateStringOrTimestamp.optional().catch(undefined),
});

export type PaymentThresholdSetting = z.infer<typeof PaymentThresholdSettingSchema>;

export interface PaymentThresholdSettingFormData {
    effectiveFrom: string;
    tiers: PaymentThresholdTier[];
}

/**
 * 시스템 기본 인정결제 기준 단계.
 * 기관이 별도 기준을 저장하지 않은 달에 분석 통계에서 폴백으로 사용한다.
 * 설정 폼의 기본값도 이 상수를 공유한다(단일 출처).
 */
export const DEFAULT_PAYMENT_THRESHOLD_TIERS: PaymentThresholdTier[] = [
    { label: '인정결제 기준', ratio: 80 },
];

/**
 * 특정 월(YYYY-MM)에 적용되는 기준 설정을 이력에서 고른다.
 * effectiveFrom <= ym 중 가장 최근 것. 없으면 null.
 * (computeCityReportData / isCurrentlyActive 와 동일한 선정 규칙)
 */
export function getApplicableThresholdSetting(
    settings: PaymentThresholdSetting[],
    ym: string,
): PaymentThresholdSetting | null {
    const applicable = settings
        .filter(s => s.effectiveFrom <= ym)
        .sort((a, b) => b.effectiveFrom.localeCompare(a.effectiveFrom));
    return applicable[0] ?? null;
}

/** 특정 월에 적용되는 기준 단계 목록 (비율 오름차순). 없으면 빈 배열. */
export function getApplicableTiers(
    settings: PaymentThresholdSetting[],
    ym: string,
): PaymentThresholdTier[] {
    const setting = getApplicableThresholdSetting(settings, ym);
    if (!setting) return [];
    return [...setting.tiers].sort((a, b) => a.ratio - b.ratio);
}

/**
 * 특정 월에 "실제로 적용할" 기준 단계. 저장된 기준이 없으면 시스템 기본값(80%)을 반환한다.
 * → 분석 통계는 어떤 달이든 기준시간 대비 결제율 달성 여부를 항상 표시할 수 있다.
 */
export function getEffectiveTiers(
    settings: PaymentThresholdSetting[],
    ym: string,
): PaymentThresholdTier[] {
    const tiers = getApplicableTiers(settings, ym);
    return tiers.length > 0 ? tiers : DEFAULT_PAYMENT_THRESHOLD_TIERS;
}
