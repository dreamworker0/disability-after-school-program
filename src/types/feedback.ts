/**
 * 피드백 (Feedbacks) 타입 정의
 */
import { z } from 'zod';
import { dateStringOrTimestamp } from '../schemas/common';

export type FeedbackStatus = 'unread' | 'read' | 'resolved';

// 읽기(fromDoc) 안전 파싱용 — 모든 필드에 .catch 폴백을 두어 렌더 크래시를 방지한다.
// createdAt/repliedAt 은 Timestamp/문자열/Date 를 모두 받아 ISO 문자열로 정규화한다.
export const FeedbackSchema = z.object({
    id: z.string().catch(''),
    organizationId: z.string().optional().catch(undefined),
    organizationName: z.string().optional().catch(undefined),
    authorUid: z.string().catch(''),
    authorName: z.string().optional().catch(undefined),
    authorEmail: z.string().optional().catch(undefined),
    userName: z.string().optional().catch(undefined),
    userEmail: z.string().optional().catch(undefined),
    category: z.string().optional().catch(undefined),
    title: z.string().optional().catch(undefined),
    content: z.string().catch(''),
    imageUrls: z.array(z.string()).optional().catch(undefined),
    message: z.string().optional().catch(undefined), // FeedbackForm.tsx에서 사용하는 필드 대응
    status: z.enum(['unread', 'read', 'resolved']).catch('unread'),
    reply: z.string().optional().catch(undefined),
    aiDraft: z.string().optional().catch(undefined),
    aiMatchedFaqId: z.string().nullable().optional().catch(undefined),
    aiMatchedFaqIndex: z.number().nullable().optional().catch(undefined), // 하위 호환성 유지용
    aiConfidence: z.number().optional().catch(undefined),
    repliedAt: dateStringOrTimestamp.optional().catch(undefined),
    repliedBy: z.literal('superAdmin').optional().catch(undefined),
    createdAt: dateStringOrTimestamp.optional().catch(undefined),
});

export type Feedback = z.infer<typeof FeedbackSchema>;

export interface CreateFeedbackData {
    message: string;
    imageUrls: string[];
    userEmail: string;
    userName: string;
    organizationId: string;
    authorUid: string;
    type?: string;
}
