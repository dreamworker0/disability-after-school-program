/**
 * 기관 일정 설정 이력 (Schedule Settings History) 타입 정의
 * organizations/{orgId}/scheduleSettings/{settingId}
 */
import { z } from 'zod';
import { dateStringOrTimestamp } from '../schemas/common';

/** 읽기(fromDoc) 안전 파싱용 — 모든 필드에 .catch 폴백을 두어 렌더 크래시를 방지한다. */
export const ScheduleSettingSchema = z.object({
    id: z.string().catch(''),
    /** 적용 시작 월 (YYYY-MM 형식, 이 달부터 적용) */
    effectiveFrom: z.string().catch(''),
    /** 주말 제외 여부 */
    excludeWeekends: z.boolean().catch(false),
    /** 공휴일 제외 여부 */
    excludeHolidays: z.boolean().catch(false),
    createdAt: dateStringOrTimestamp.optional().catch(undefined),
    updatedAt: dateStringOrTimestamp.optional().catch(undefined),
});

export type ScheduleSetting = z.infer<typeof ScheduleSettingSchema>;

export interface ScheduleSettingFormData {
    effectiveFrom: string;
    excludeWeekends: boolean;
    excludeHolidays: boolean;
}
