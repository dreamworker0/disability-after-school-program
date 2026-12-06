/**
 * Firestore — 사용자 (Users) 관련 함수
 */
import {
    doc, getDoc, setDoc, updateDoc, deleteDoc,
    collection, query, where, getDocs,
    serverTimestamp,
    type DocumentData,
    getCountFromServer,
} from 'firebase/firestore';
import { db } from '../firebase';
import type { User } from '../../types/user';
import { createZodConverter, userSchema } from '../../schemas';
import { captureError } from '../sentry';
import { localCache } from '../localCache';

const userConverter = createZodConverter(userSchema);

// 사용자 조회
export const getUser = async (uid: string) => {
    try {
        const snap = await getDoc(doc(db, 'users', uid).withConverter(userConverter));
        return snap.exists() ? snap.data() : null;
    } catch (error) {
        captureError(error, { context: 'getUser', uid });
        throw error;
    }
};

// 사용자 생성
export const createUser = async (uid: string, data: Partial<User>) => {
    try {
        await setDoc(doc(db, 'users', uid), {
            ...data,
            createdAt: serverTimestamp(),
        });
    } catch (error) {
        captureError(error, { context: 'createUser', uid, data });
        throw error;
    }
};

// 직원 본인의 '기관 나가기' — 소속만 비운다(organizationId:null).
// 규칙상 users 문서 삭제는 superAdmin 만 가능해서, 예전처럼 본인 문서를 지우려 하면 항상 권한 오류였다.
// 소속이 비면 useUserSync 구독이 갱신을 잡고 AuthGuard 가 초대 코드 화면(/invite)으로 보낸다.
// 관리자는 규칙이 막는다(마지막 관리자 이탈 방지) — 호출 전에 화면에서 안내한다.
export const leaveMyOrganization = async (uid: string) => {
    try {
        await updateDoc(doc(db, 'users', uid), { organizationId: null, role: 'employee' });
        localCache.invalidatePrefix('organizationMembers_');
    } catch (error) {
        captureError(error, { context: 'leaveMyOrganization', uid });
        throw error;
    }
};

// superAdmin 이 기관 멤버를 내보낼 때 쓴다 (사용자 문서 삭제 — 규칙상 superAdmin 전용).
export const leaveOrganization = async (uid: string) => {
    try {
        await deleteDoc(doc(db, 'users', uid));
    localCache.invalidatePrefix('organizationMembers_');
    } catch (error) {
        captureError(error, { context: 'leaveOrganization', uid });
        throw error;
    }
};

// 사용자 정보 수정
export const updateUser = async (uid: string, data: Partial<User>) => {
    // updateUser의 경우 data의 일부 필드만 수정될 수 있으므로 Converter를 씌우지 않거나, 
    // updateDoc 파라미터로 그대로 사용하되 타입 제한을 Partial<User>로 제한합니다.
    try {
        await updateDoc(doc(db, 'users', uid), data);
    localCache.invalidatePrefix('organizationMembers_');
    } catch (error) {
        captureError(error, { context: 'updateUser', uid, data });
        throw error;
    }
};

// 기관 소속 직원 목록 조회
export const getOrganizationMembers = async (orgId: string) => {
    try {
        const cacheKey = `organizationMembers_${orgId}`;
        return await localCache.getOrFetch(cacheKey, async () => {
            const q = query(
                collection(db, 'users').withConverter(userConverter),
                where('organizationId', '==', orgId)
            );
            const snap = await getDocs(q);
            return snap.docs.map(d => d.data());
        }, 60000);
    } catch (error) {
        captureError(error, { context: 'getOrganizationMembers', orgId });
        throw error;
    }
};

// 전체 기관별 유효 멤버 수 조회 (미활성 기관 판별용)
export const getOrgMemberCounts = async (organizationId: string): Promise<Record<string, number>> => {
    try {
        const q = query(
            collection(db, 'users'),
            where('organizationId', '==', organizationId)
        );
        const snap = await getCountFromServer(q);
        return {
            [organizationId]: snap.data().count
        };
    } catch (error) {
        captureError(error, { context: 'getOrgMemberCounts', organizationId });
        throw error;
    }
};

// 기관의 특정 역할을 가진 멤버 조회
export const getOrganizationMembersByRole = async (orgId: string, role: string) => {
    try {
        const q = query(
            collection(db, 'users').withConverter(userConverter),
            where('organizationId', '==', orgId),
            where('role', '==', role)
        );
        const snap = await getDocs(q);
        return snap.docs.map(d => ({ ...d.data(), id: d.id }));
    } catch (error) {
        captureError(error, { context: 'getOrganizationMembersByRole', orgId, role });
        throw error;
    }
};

