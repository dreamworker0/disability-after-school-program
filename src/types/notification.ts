/**
 * 알림 (Notifications) 타입 정의
 */
import { z } from 'zod';
import { dateStringOrTimestamp } from '../schemas/common';

// 읽기(fromDoc) 안전 파싱용 — 모든 필드에 .catch 폴백을 두어 렌더 크래시를 방지한다.
export const NotificationSchema = z.object({
    id: z.string().catch(''),
    targetUid: z.string().catch(''),
    title: z.string().catch(''),
    message: z.string().catch(''),
    type: z.string().optional().catch(undefined),
    read: z.boolean().catch(false),
    createdAt: dateStringOrTimestamp.optional().catch(undefined),
});

export type Notification = z.infer<typeof NotificationSchema>;
