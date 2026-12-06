/**
 * Firestore — 인정결제 기준(결제율 임계) 이력 (PaymentThresholdSettings) 관련 함수
 * organizations/{orgId}/paymentThresholdSettings/{settingId}
 *
 * 패턴은 cityHoursSettings 와 동일하다(effectiveFrom 기반 이력, safeParse 폴백).
 */
import {
    doc, deleteDoc,
    collection, query, getDocs,
    addDoc, updateDoc,
    orderBy, serverTimestamp,
} from 'firebase/firestore';
import { db } from '../firebase';
import { captureError } from '../sentry';
import type {
    PaymentThresholdSetting,
    PaymentThresholdSettingFormData,
} from '../../types/paymentThresholdSetting';
import { PaymentThresholdSettingSchema } from '../../types/paymentThresholdSetting';

const SUB_COL = 'paymentThresholdSettings';

// Timestamp→ISO 변환 및 필드별 폴백은 PaymentThresholdSettingSchema 가 담당한다.
function fromDoc(id: string, data: Record<string, unknown>): PaymentThresholdSetting {
    const parsed = PaymentThresholdSettingSchema.safeParse({ ...data, id });
    if (!parsed.success) {
        captureError(new Error(`[Zod] PaymentThresholdSetting ${id} 파싱 실패`), {
            context: 'paymentThresholdSettings.fromDoc', errors: parsed.error.format(),
        });
        return PaymentThresholdSettingSchema.parse({ id });
    }
    return parsed.data;
}

/** 기관의 전체 인정결제 기준 이력 조회 (effectiveFrom 내림차순) */
export const getPaymentThresholdSettings = async (
    orgId: string,
): Promise<PaymentThresholdSetting[]> => {
    try {
        const q = query(
            collection(db, 'organizations', orgId, SUB_COL),
            orderBy('effectiveFrom', 'desc')
        );
        const snap = await getDocs(q);
        return snap.docs.map(d => fromDoc(d.id, d.data() as Record<string, unknown>));
    } catch (error) {
        captureError(error as Error, { context: 'getPaymentThresholdSettings', orgId });
        throw error;
    }
};

/** 새 인정결제 기준 이력 추가 */
export const addPaymentThresholdSetting = async (
    orgId: string,
    data: PaymentThresholdSettingFormData
): Promise<string> => {
    try {
        const docRef = await addDoc(collection(db, 'organizations', orgId, SUB_COL), {
            effectiveFrom: data.effectiveFrom,
            tiers: data.tiers,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
        });
        return docRef.id;
    } catch (error) {
        captureError(error as Error, { context: 'addPaymentThresholdSetting', orgId, data });
        throw error;
    }
};

/** 기존 인정결제 기준 이력 수정 */
export const updatePaymentThresholdSetting = async (
    orgId: string,
    settingId: string,
    data: Partial<PaymentThresholdSettingFormData>
): Promise<void> => {
    try {
        await updateDoc(doc(db, 'organizations', orgId, SUB_COL, settingId), {
            ...data,
            updatedAt: serverTimestamp(),
        });
    } catch (error) {
        captureError(error as Error, { context: 'updatePaymentThresholdSetting', orgId, settingId, data });
        throw error;
    }
};

/** 인정결제 기준 이력 삭제 */
export const deletePaymentThresholdSetting = async (
    orgId: string,
    settingId: string,
): Promise<void> => {
    try {
        await deleteDoc(doc(db, 'organizations', orgId, SUB_COL, settingId));
    } catch (error) {
        captureError(error as Error, { context: 'deletePaymentThresholdSetting', orgId, settingId });
        throw error;
    }
};
