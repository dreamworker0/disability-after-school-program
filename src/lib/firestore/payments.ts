/**
 * Firestore — 결제 (Payments) 관련 함수
 */
import {
    collection, query, where, orderBy, getDocs
} from 'firebase/firestore';
import { db } from '../firebase';
import { captureError } from '../sentry';
import { paymentSchema, type Payment } from '../../schemas/payment';
import { createDocParser } from './parseDoc';

// AI_RULES.md: Firestore 데이터는 `as` 캐스팅 없이 safeParse 로 검증한다.
export type PaymentData = Payment;

const fromDoc = createDocParser(paymentSchema, 'Payment');

// 사용자의 결제 내역 조회
export const getUserPayments = async (uid: string): Promise<PaymentData[]> => {
    try {
        const q = query(
            collection(db, 'payments'),
            where('uid', '==', uid),
            orderBy('createdAt', 'desc')
        );
        const snap = await getDocs(q);
        return snap.docs.map(d => fromDoc(d.id, d.data()));
    } catch (error) {
        captureError(error, { context: 'getUserPayments', uid });
        throw error;
    }
};
