/**
 * 시비(시 추가급여) 기본 시간 이력 타입 정의
 * organizations/{orgId}/cityHoursSettings/{settingId}
 */
import { z } from 'zod';
import { dateStringOrTimestamp } from '../schemas/common';

/** 읽기(fromDoc) 안전 파싱용 — 모든 필드에 .catch 폴백을 두어 렌더 크래시를 방지한다. */
export const CityHoursSettingSchema = z.object({
    id: z.string().catch(''),
    /** 적용 시작 월 (YYYY-MM 형식) */
    effectiveFrom: z.string().catch(''),
    /** 시비 기본 시간 (시간/월) */
    cityHours: z.coerce.number().catch(0),
    createdAt: dateStringOrTimestamp.optional().catch(undefined),
    updatedAt: dateStringOrTimestamp.optional().catch(undefined),
});

export type CityHoursSetting = z.infer<typeof CityHoursSettingSchema>;

export interface CityHoursSettingFormData {
    effectiveFrom: string;
    cityHours: number;
}
