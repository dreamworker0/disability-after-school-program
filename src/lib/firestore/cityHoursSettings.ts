/**
 * Firestore — 시비 기본 시간 이력 (CityHoursSettings) 관련 함수
 * organizations/{orgId}/cityHoursSettings/{settingId}
 */
import {
    doc, deleteDoc,
    collection, query, getDocs,
    addDoc, updateDoc,
    orderBy, serverTimestamp,
} from 'firebase/firestore';
import { db } from '../firebase';
import { captureError } from '../sentry';
import type { CityHoursSetting, CityHoursSettingFormData } from '../../types/cityHoursSetting';
import { CityHoursSettingSchema } from '../../types/cityHoursSetting';

const SUB_COL = 'cityHoursSettings';

// Timestamp→ISO 변환 및 필드별 폴백은 CityHoursSettingSchema 가 담당한다.
function fromDoc(id: string, data: Record<string, unknown>): CityHoursSetting {
    const parsed = CityHoursSettingSchema.safeParse({ ...data, id });
    if (!parsed.success) {
        captureError(new Error(`[Zod] CityHoursSetting ${id} 파싱 실패`), {
            context: 'cityHoursSettings.fromDoc', errors: parsed.error.format(),
        });
        return CityHoursSettingSchema.parse({ id });
    }
    return parsed.data;
}

/** 기관의 전체 시비 시간 이력 조회 (effectiveFrom 내림차순) */
export const getCityHoursSettings = async (orgId: string): Promise<CityHoursSetting[]> => {
    try {
        const q = query(
            collection(db, 'organizations', orgId, SUB_COL),
            orderBy('effectiveFrom', 'desc')
        );
        const snap = await getDocs(q);
        return snap.docs.map(d => fromDoc(d.id, d.data() as Record<string, unknown>));
    } catch (error) {
        captureError(error as Error, { context: 'getCityHoursSettings', orgId });
        throw error;
    }
};

/** 새 시비 시간 이력 추가 */
export const addCityHoursSetting = async (
    orgId: string,
    data: CityHoursSettingFormData
): Promise<string> => {
    try {
        const docRef = await addDoc(collection(db, 'organizations', orgId, SUB_COL), {
            effectiveFrom: data.effectiveFrom,
            cityHours: data.cityHours,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
        });
        return docRef.id;
    } catch (error) {
        captureError(error as Error, { context: 'addCityHoursSetting', orgId, data });
        throw error;
    }
};

/** 기존 시비 시간 이력 수정 */
export const updateCityHoursSetting = async (
    orgId: string,
    settingId: string,
    data: Partial<CityHoursSettingFormData>
): Promise<void> => {
    try {
        await updateDoc(doc(db, 'organizations', orgId, SUB_COL, settingId), {
            ...data,
            updatedAt: serverTimestamp(),
        });
    } catch (error) {
        captureError(error as Error, { context: 'updateCityHoursSetting', orgId, settingId, data });
        throw error;
    }
};

/** 시비 시간 이력 삭제 */
export const deleteCityHoursSetting = async (orgId: string, settingId: string): Promise<void> => {
    try {
        await deleteDoc(doc(db, 'organizations', orgId, SUB_COL, settingId));
    } catch (error) {
        captureError(error as Error, { context: 'deleteCityHoursSetting', orgId, settingId });
        throw error;
    }
};
