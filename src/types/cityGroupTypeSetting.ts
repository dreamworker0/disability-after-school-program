/**
 * 시비 그룹형태(단가) 이력 타입 정의
 * organizations/{orgId}/cityGroupTypeSettings/{settingId}
 *
 * 시비(시 추가급여)는 그룹 형태(예: 2인, 3인, 집중서비스-1인)에 따라 시간당 단가가
 * 다르고 매년 상승한다. 그 단가표를 시비 기본 시간 이력(cityHoursSettings)·인정결제
 * 기준 이력(paymentThresholdSettings)과 동일하게 effectiveFrom 기반 이력으로 관리한다.
 * 한 시점에 그룹형태가 여러 개(2인/3인/1인)이므로 groupTypes 배열로 담는다.
 */
import { z } from 'zod';
import { dateStringOrTimestamp } from '../schemas/common';

/** 시비 그룹형태 1개 (이름 + 시간당 단가) */
export const CityGroupTypeSchema = z.object({
    /** 그룹형태 이름 (예: '2인', '3인', '집중서비스-1인') */
    label: z.string().catch(''),
    /** 시간당 단가 (원/시간) — 예: 17270 */
    unitPrice: z.coerce.number().catch(0),
});
export type CityGroupType = z.infer<typeof CityGroupTypeSchema>;

/** 읽기(fromDoc) 안전 파싱용 — 모든 필드에 .catch 폴백을 두어 렌더 크래시를 방지한다. */
export const CityGroupTypeSettingSchema = z.object({
    id: z.string().catch(''),
    /** 적용 시작 월 (YYYY-MM 형식) */
    effectiveFrom: z.string().catch(''),
    /** 그룹형태 목록 */
    groupTypes: z.array(CityGroupTypeSchema).catch([]),
    createdAt: dateStringOrTimestamp.optional().catch(undefined),
    updatedAt: dateStringOrTimestamp.optional().catch(undefined),
});

export type CityGroupTypeSetting = z.infer<typeof CityGroupTypeSettingSchema>;

export interface CityGroupTypeSettingFormData {
    effectiveFrom: string;
    groupTypes: CityGroupType[];
}

/**
 * 특정 월(YYYY-MM)에 적용되는 그룹형태 설정을 이력에서 고른다.
 * effectiveFrom <= ym 중 가장 최근 것. 없으면 null.
 * (cityHoursSettings / paymentThresholdSettings 와 동일한 선정 규칙)
 */
export function getApplicableGroupTypeSetting(
    settings: CityGroupTypeSetting[],
    ym: string,
): CityGroupTypeSetting | null {
    const applicable = settings
        .filter(s => s.effectiveFrom <= ym)
        .sort((a, b) => b.effectiveFrom.localeCompare(a.effectiveFrom));
    return applicable[0] ?? null;
}

/** 특정 월에 적용되는 그룹형태 목록. 없으면 빈 배열. */
export function getApplicableGroupTypes(
    settings: CityGroupTypeSetting[],
    ym: string,
): CityGroupType[] {
    const setting = getApplicableGroupTypeSetting(settings, ym);
    return setting ? setting.groupTypes : [];
}

/**
 * 특정 월·그룹형태 이름(label)에 해당하는 시간당 단가(원/시간)를 구한다.
 * 매칭되는 그룹형태가 없으면 null.
 */
export function getGroupTypeRate(
    settings: CityGroupTypeSetting[],
    ym: string,
    label: string,
): number | null {
    if (!label) return null;
    const match = getApplicableGroupTypes(settings, ym).find(g => g.label === label);
    return match ? match.unitPrice : null;
}
