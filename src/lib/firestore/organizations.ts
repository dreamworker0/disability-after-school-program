/**
 * Firestore — 기관 (Organizations) 관련 함수
 */
import {
    doc, getDoc, updateDoc,
    collection, query, where, getDocs, addDoc, getCountFromServer,
    orderBy, limit, serverTimestamp, writeBatch,
} from 'firebase/firestore';
import { getFunctions, httpsCallable } from 'firebase/functions';
import app, { db } from '../firebase';
import type { Organization, OrgStatus } from '../../types/organization';
import { createZodConverter, organizationSchema } from '../../schemas';
import { captureError } from '../sentry';

const orgConverter = createZodConverter(organizationSchema);

// ========================
// 초대 코드
// ========================

// 초대 코드는 클라이언트에서 만들거나 쓰지 않는다 — 발급은 서버(regenerateInviteCode·autoApproveOrgApplication)만.
// 예전 generateInviteCode 는 Math.random(예측 가능)을 썼고, 기관 admin 이 updateDoc 으로 inviteCode 를
// 임의 값으로 쓸 수 있어 다른 기관 코드를 가로챌 수 있었다(firestore.rules 가 이제 admin 쓰기를 막는다).

// 초대 코드로 기관 찾기
export const findOrganizationByInviteCode = async (code: string) => {
    try {
        const q = query(
            collection(db, 'organizations').withConverter(orgConverter),
            where('inviteCode', '==', code),
            where('status', '==', 'approved'),
            limit(1)
        );
        const snap = await getDocs(q);
        return snap.empty ? null : snap.docs[0].data();
    } catch (error) {
        captureError(error, { context: 'findOrganizationByInviteCode' });
        throw error;
    }
};

// 초대 코드 재발급 — 서버 콜러블(CSPRNG + 트랜잭션 중복 확인). 값은 클라이언트가 정하지 않는다.
// admin 은 자기 기관만, superAdmin 은 심사·지원 목적으로 어느 기관이든 발급할 수 있다.
export const regenerateInviteCode = async (orgId: string): Promise<string> => {
    try {
        const functions = getFunctions(app, 'asia-northeast3');
        const callable = httpsCallable<{ orgId: string }, { inviteCode: string; inviteCodeIssuedAtMs: number }>(
            functions, 'regenerateInviteCode',
        );
        const result = await callable({ orgId });
        return result.data.inviteCode;
    } catch (error) {
        captureError(error, { context: 'regenerateInviteCode', orgId });
        throw error;
    }
};

// ========================
// 기관 CRUD
// ========================

// 기관 생성 — **superAdmin 전용**(테스트 기관 생성: superAdminTestOrg.ts).
// firestore.rules 가 organizations create 를 isSuperAdmin() 으로만 연다. 일반 기관 신청은
// 클라이언트에서 문서를 만들지 않는다 — submitOrgApplication(Cloud Function)만 만든다.
// (예전 규칙은 로그인 사용자 누구나 status:'approved'·임의 inviteCode·위조 aiVerifyDetail 로
//  문서를 만들어 승인 심사를 우회할 수 있었다.)
export const createOrganizationAsSuperAdmin = async (data: Partial<Organization>) => {
    try {
        const docRef = await addDoc(collection(db, 'organizations'), {
            ...data,
            status: 'pending',
            createdAt: serverTimestamp(),
        });
        return docRef.id;
    } catch (error) {
        captureError(error, { context: 'createOrganization', data });
        throw error;
    }
};

// 기관 조회
export const getOrganization = async (orgId: string) => {
    try {
        const snap = await getDoc(doc(db, 'organizations', orgId).withConverter(orgConverter));
        return snap.exists() ? snap.data() : null;
    } catch (error) {
        captureError(error, { context: 'getOrganization', orgId });
        throw error;
    }
};

// 기관 정보 수정
export const updateOrganization = async (orgId: string, data: Partial<Organization>) => {
    try {
        await updateDoc(doc(db, 'organizations', orgId), data);
    } catch (error) {
        captureError(error, { context: 'updateOrganization', orgId, data });
        throw error;
    }
};

// 기관 Soft delete (30일 내 복구 가능)
// 소속 직원 문서도 함께 삭제 → 재로그인 시 초대 코드 화면으로 이동
export const deleteOrganization = async (orgId: string) => {
    try {
        const usersQuery = query(
            collection(db, 'users'),
            where('organizationId', '==', orgId)
        );
        const usersSnap = await getDocs(usersQuery);
        const batch = writeBatch(db);
        usersSnap.docs.forEach(userDoc => {
            batch.delete(userDoc.ref);
        });
        batch.update(doc(db, 'organizations', orgId), {
            status: 'deleted',
            deletedAt: serverTimestamp(),
        });
        await batch.commit();
    } catch (error) {
        captureError(error, { context: 'deleteOrganization', orgId });
        throw error;
    }
};

/**
 * 영구 삭제 — Cloud Function(purgeOrganization)에 위임한다.
 *
 * 클라이언트에서 직접 지우면 users·기관 문서만 없앨 수 있고, 기관의 도메인 데이터
 * (이용자·활동기록·활동계획·반별매칭 등)는 남는다. 게다가 보안 규칙이
 * `isOrgMember(resource.data.orgId)` 기준이라 기관과 소속 users 가 사라지는 순간
 * 그 orgId 를 가진 사용자가 존재할 수 없게 되어 **앱에서 접근조차 불가능한 고아**가 된다.
 * 그래서 Admin SDK 로 서버에서 전량 정리한다.
 */
export const permanentDeleteOrganization = async (orgId: string) => {
    try {
        const purgeOrganization = httpsCallable<{ orgId: string }, { orgId: string; results: unknown }>(
            getFunctions(app, 'asia-northeast3'),
            'purgeOrganization'
        );
        await purgeOrganization({ orgId });
    } catch (error) {
        captureError(error, { context: 'permanentDeleteOrganization', orgId });
        throw error;
    }
};

// 삭제된 기관 복구 (deleted / withdrawn 공통)
export const restoreOrganization = async (orgId: string) => {
    try {
        await updateDoc(doc(db, 'organizations', orgId), {
            status: 'approved',
            deletedAt: null,
            withdrawnAt: null,
        });
    } catch (error) {
        captureError(error, { context: 'restoreOrganization', orgId });
        throw error;
    }
};

// 기관 자진 탈퇴 — admin 이 자신의 기관을 서비스에서 탈퇴.
// status·생명주기 필드는 admin 이 직접 쓸 수 없으므로(firestore.rules) Cloud Function 경유.
// orgId 는 서버가 호출자(admin) 본인 문서에서 도출하므로 클라이언트는 사유만 전달한다.
export const withdrawOrganization = async (reason: string, reasonDetail?: string) => {
    const functions = getFunctions(app, 'asia-northeast3');
    const callable = httpsCallable<
        { reason: string; reasonDetail?: string },
        { success: boolean; orgId: string }
    >(functions, 'withdrawOrganization');
    const result = await callable({ reason, reasonDetail });
    return result.data;
};

// ========================
// 기관 상태별 조회 / 구독
// ========================

/**
 * 테스트 기관(슈퍼관리자 전용) 목록.
 *
 * status 와 함께 걸러야 하지만 복합 조건 쿼리는 색인이 필요하므로 isTestOrg 단일
 * 필드로만 조회하고 status 는 호출한 쪽에서 메모리로 거른다 — 테스트 기관은 많아야 몇 개다.
 * 필드가 없는 기존 기관은 이 쿼리에 잡히지 않는다(Firestore 는 필드 없는 문서를 제외).
 */
export const getTestOrganizations = async () => {
    try {
        const q = query(
            collection(db, 'organizations').withConverter(orgConverter),
            where('isTestOrg', '==', true)
        );
        const snap = await getDocs(q);
        return snap.docs.map(d => d.data());
    } catch (error) {
        captureError(error, { context: 'getTestOrganizations' });
        throw error;
    }
};

/** 상태별 기관 수에서 테스트 기관을 뺀 값 (음수 방지) */
const countExcludingTestOrgs = async (status: OrgStatus): Promise<number> => {
    const q = query(collection(db, 'organizations'), where('status', '==', status));
    const [snap, testOrgs] = await Promise.all([
        getCountFromServer(q),
        // 테스트 기관 조회가 실패해도 통계 자체는 보여주는 편이 낫다.
        getTestOrganizations().catch(() => []),
    ]);
    const testCount = testOrgs.filter(o => o.status === status).length;
    return Math.max(0, snap.data().count - testCount);
};

// 대기 중 기관 모집 카운트 (테스트 기관 제외)
export const getPendingOrganizationsCount = async () => {
    try {
        return await countExcludingTestOrgs('pending');
    } catch (error) {
        captureError(error, { context: 'getPendingOrganizationsCount' });
        throw error;
    }
};

// 승인된 기관 모집 카운트 (테스트 기관 제외)
export const getApprovedOrganizationsCount = async () => {
    try {
        return await countExcludingTestOrgs('approved');
    } catch (error) {
        captureError(error, { context: 'getApprovedOrganizationsCount' });
        throw error;
    }
};

// 대기 중 기관 목록 조회
export const getPendingOrganizations = async () => {
    try {
        const q = query(
            collection(db, 'organizations').withConverter(orgConverter),
            where('status', '==', 'pending'),
            orderBy('createdAt', 'desc')
        );
        const snap = await getDocs(q);
        return snap.docs.map(d => d.data());
    } catch (error) {
        captureError(error, { context: 'getPendingOrganizations' });
        throw error;
    }
};

// 거절된 기관 목록 조회
export const getRejectedOrganizations = async () => {
    try {
        const q = query(
            collection(db, 'organizations').withConverter(orgConverter),
            where('status', '==', 'rejected'),
            orderBy('createdAt', 'desc')
        );
        const snap = await getDocs(q);
        return snap.docs.map(d => d.data());
    } catch (error) {
        captureError(error, { context: 'getRejectedOrganizations' });
        throw error;
    }
};

// 삭제된 기관 목록 조회
export const getDeletedOrganizations = async () => {
    try {
        const q = query(
            collection(db, 'organizations').withConverter(orgConverter),
            where('status', '==', 'deleted'),
            orderBy('deletedAt', 'desc')
        );
        const snap = await getDocs(q);
        return snap.docs.map(d => d.data());
    } catch (error) {
        captureError(error, { context: 'getDeletedOrganizations' });
        throw error;
    }
};

// 자진 탈퇴한 기관 목록 조회
export const getWithdrawnOrganizations = async () => {
    try {
        const q = query(
            collection(db, 'organizations').withConverter(orgConverter),
            where('status', '==', 'withdrawn'),
            orderBy('withdrawnAt', 'desc')
        );
        const snap = await getDocs(q);
        return snap.docs.map(d => d.data());
    } catch (error) {
        captureError(error, { context: 'getWithdrawnOrganizations' });
        throw error;
    }
};

/**
 * 승인된 기관 목록 조회.
 *
 * @param opts.excludeTestOrgs 통계·집계에 쓸 때 true. 기관 관리 화면처럼 테스트 기관도
 *   보이고 관리(삭제 등)돼야 하는 곳에서는 기본값(false)을 쓴다.
 */
export const getApprovedOrganizations = async (opts?: { excludeTestOrgs?: boolean }) => {
    try {
        const q = query(
            collection(db, 'organizations').withConverter(orgConverter),
            where('status', '==', 'approved'),
            orderBy('createdAt', 'desc')
        );
        const snap = await getDocs(q);
        const orgs = snap.docs.map(d => d.data());
        return opts?.excludeTestOrgs ? orgs.filter(o => o.isTestOrg !== true) : orgs;
    } catch (error) {
        captureError(error, { context: 'getApprovedOrganizations' });
        throw error;
    }
};

// ========================
// 기관 승인 / 거절
// ========================

// 기관 승인 (superAdmin) — 초대 코드는 서버가 먼저 발급하고, 상태만 여기서 바꾼다.
export const approveOrganization = async (orgId: string) => {
    try {
        const inviteCode = await regenerateInviteCode(orgId);
        await updateDoc(doc(db, 'organizations', orgId), {
            status: 'approved',
            approvedAt: serverTimestamp(),
        });
        return inviteCode;
    } catch (error) {
        captureError(error, { context: 'approveOrganization', orgId });
        throw error;
    }
};

// 기관 거절
// reason 은 신청자에게 반려 알림톡(UJ_8986)으로 그대로 전달되므로 호출측에서 빈 값을 거른다.
export const rejectOrganization = async (orgId: string, reason: string) => {
    try {
        await updateDoc(doc(db, 'organizations', orgId), {
            status: 'rejected',
            rejectedAt: new Date(),
            rejectionReason: reason,
        });
    } catch (error) {
        captureError(error, { context: 'rejectOrganization', orgId });
        throw error;
    }
};
