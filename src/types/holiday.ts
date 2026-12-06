/**
 * 커스텀 휴일 (Custom Holidays) 타입 정의
 */
import { z } from 'zod';
import { dateStringOrTimestamp } from '../schemas/common';

// 읽기(fromDoc) 안전 파싱용 — 모든 필드에 .catch 폴백을 두어 렌더 크래시를 방지한다.
export const CustomHolidaySchema = z.object({
    id: z.string().catch(''),
    date: z.string().catch(''),        // 'YYYY-MM-DD'
    name: z.string().catch(''),
    createdAt: dateStringOrTimestamp.optional().catch(undefined),
});

export type CustomHoliday = z.infer<typeof CustomHolidaySchema>;
