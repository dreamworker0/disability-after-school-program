import { z } from 'zod';
import { dateStringOrTimestamp } from './common';

/**
 * 결제(payments) 컬렉션 스키마.
 * AI_RULES.md: Firestore 데이터는 `as` 캐스팅 없이 safeParse 로 검증한다.
 * 모든 필드에 `.catch` 폴백을 두어 createDocParser 의 `schema.parse({ id })` 폴백이 성립하도록 한다.
 */
export const paymentSchema = z.object({
    id: z.string().catch(''),
    paymentKey: z.string().catch(''),
    orderId: z.string().catch(''),
    totalAmount: z.number().catch(0),
    method: z.string().catch(''),
    status: z.string().catch(''),
    requestedAt: z.string().catch(''),
    approvedAt: z.string().catch(''),
    uid: z.string().catch(''),
    // Firestore Timestamp / ISO 문자열 모두 허용 → ISO 문자열로 정규화
    createdAt: dateStringOrTimestamp.catch(''),
});

export type Payment = z.infer<typeof paymentSchema>;
