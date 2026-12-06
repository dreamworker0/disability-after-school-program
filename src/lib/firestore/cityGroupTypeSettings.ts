/**
 * Firestore — 시비 그룹형태(단가) 이력 (CityGroupTypeSettings) 관련 함수
 * organizations/{orgId}/cityGroupTypeSettings/{settingId}
 *
 * 패턴은 paymentThresholdSettings / cityHoursSettings 와 동일하다
 * (effectiveFrom 기반 이력, safeParse 폴백).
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
    CityGroupTypeSetting,
    CityGroupTypeSettingFormData,
} from '../../types/cityGroupTypeSetting';
import { CityGroupTypeSettingSchema } from '../../types/cityGroupTypeSetting';

const SUB_COL = 'cityGroupTypeSettings';

// Timestamp→ISO 변환 및 필드별 폴백은 CityGroupTypeSettingSchema 가 담당한다.
function fromDoc(id: string, data: Record<string, unknown>): CityGroupTypeSetting {
    const parsed = CityGroupTypeSettingSchema.safeParse({ ...data, id });
    if (!parsed.success) {
        captureError(new Error(`[Zod] CityGroupTypeSetting ${id} 파싱 실패`), {
            context: 'cityGroupTypeSettings.fromDoc', errors: parsed.error.format(),
        });
        return CityGroupTypeSettingSchema.parse({ id });
    }
    return parsed.data;
}

/** 기관의 전체 시비 그룹형태 이력 조회 (effectiveFrom 내림차순) */
export const getCityGroupTypeSettings = async (
    orgId: string,
): Promise<CityGroupTypeSetting[]> => {
    try {
        const q = query(
            collection(db, 'organizations', orgId, SUB_COL),
            orderBy('effectiveFrom', 'desc')
        );
        const snap = await getDocs(q);
        return snap.docs.map(d => fromDoc(d.id, d.data() as Record<string, unknown>));
    } catch (error) {
        captureError(error as Error, { context: 'getCityGroupTypeSettings', orgId });
        throw error;
    }
};

/** 새 시비 그룹형태 이력 추가 */
export const addCityGroupTypeSetting = async (
    orgId: string,
    data: CityGroupTypeSettingFormData
): Promise<string> => {
    try {
        const docRef = await addDoc(collection(db, 'organizations', orgId, SUB_COL), {
            effectiveFrom: data.effectiveFrom,
            groupTypes: data.groupTypes,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
        });
        return docRef.id;
    } catch (error) {
        captureError(error as Error, { context: 'addCityGroupTypeSetting', orgId, data });
        throw error;
    }
};

/** 기존 시비 그룹형태 이력 수정 */
export const updateCityGroupTypeSetting = async (
    orgId: string,
    settingId: string,
    data: Partial<CityGroupTypeSettingFormData>
): Promise<void> => {
    try {
        await updateDoc(doc(db, 'organizations', orgId, SUB_COL, settingId), {
            ...data,
            updatedAt: serverTimestamp(),
        });
    } catch (error) {
        captureError(error as Error, { context: 'updateCityGroupTypeSetting', orgId, settingId, data });
        throw error;
    }
};

/** 시비 그룹형태 이력 삭제 */
export const deleteCityGroupTypeSetting = async (
    orgId: string,
    settingId: string,
): Promise<void> => {
    try {
        await deleteDoc(doc(db, 'organizations', orgId, SUB_COL, settingId));
    } catch (error) {
        captureError(error as Error, { context: 'deleteCityGroupTypeSetting', orgId, settingId });
        throw error;
    }
};
