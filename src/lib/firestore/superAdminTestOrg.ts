/**
 * superAdminTestOrg — 슈퍼관리자 전용 테스트 기관 준비
 *
 * 슈퍼관리자 계정에는 소속 기관(organizationId)이 없다(AuthGuard 주석 참고).
 * 그래서 admin 화면(설정·이용자 관리·활동계획 등)에 들어가면 조회할 기관이 없어
 * 화면이 비어 있거나 아무것도 불러오지 못한다.
 *
 * 남의 기관 데이터를 건드리지 않고 admin 화면을 직접 써보려면 슈퍼관리자 자신이
 * 운영하는 기관이 하나 필요하다. 이 모듈은 그 기관("테스트00기관")을 만들고
 * 슈퍼관리자 계정을 거기에 소속시킨다.
 *
 * 권한: firestore.rules 상 슈퍼관리자는 기관 생성(applicantUid == 본인),
 * 기관 수정(isSuperAdmin), 본인 users 문서 수정(isSuperAdmin)이 모두 가능하므로
 * Cloud Function 없이 클라이언트에서 완결된다.
 */
import { doc, updateDoc, collection, query, where, getDocs, serverTimestamp } from 'firebase/firestore';
import { db } from '../firebase';
import { createZodConverter, organizationSchema } from '../../schemas';
import { captureError } from '../sentry';
import { createOrganizationAsSuperAdmin, updateOrganization, regenerateInviteCode } from './organizations';
import type { Organization } from '../../types/organization';

const orgConverter = createZodConverter(organizationSchema);

/** 슈퍼관리자 테스트 기관의 기본 이름 */
export const SUPER_ADMIN_TEST_ORG_NAME = '테스트00기관';

/**
 * 이 슈퍼관리자가 이미 만든 테스트 기관을 찾는다.
 *
 * applicantUid 단일 필드로만 조회한 뒤 나머지는 메모리에서 거른다 —
 * 복합 조건으로 쿼리하면 색인이 필요한데, 슈퍼관리자가 신청자인 기관은 많아야 몇 개다.
 * 삭제/탈퇴 처리된 기관은 되살리지 않고 새로 만든다.
 */
async function findExistingTestOrg(uid: string): Promise<string | null> {
    const q = query(
        collection(db, 'organizations').withConverter(orgConverter),
        where('applicantUid', '==', uid),
    );
    const snap = await getDocs(q);
    const match = snap.docs.find(d => {
        const org = d.data();
        if (org.status === 'deleted' || org.status === 'withdrawn') return false;
        return org.isTestOrg === true || org.name === SUPER_ADMIN_TEST_ORG_NAME;
    });
    return match ? match.id : null;
}

/**
 * 슈퍼관리자용 테스트 기관을 준비하고 그 기관 ID를 돌려준다.
 *
 * 이미 만들어 둔 기관이 있으면 새로 만들지 않고 재사용한다 — 버튼을 두 번 눌러도
 * 기관이 늘어나면 안 된다.
 *
 * 기관을 만든 뒤 users/{uid}.organizationId 를 갱신하면 setCustomClaims 트리거가
 * Custom Claims(orgId)를 따라 갱신한다. 호출한 쪽에서 반드시 ID 토큰을 강제로
 * 새로 발급받아야(getIdToken(true)) 새 claims 로 Firestore 규칙을 통과한다.
 *
 * @param uid 슈퍼관리자 UID
 * @param email 슈퍼관리자 이메일 (기관 담당자 정보로 기록)
 */
export async function ensureSuperAdminTestOrg(uid: string, email?: string): Promise<string> {
    try {
        const existing = await findExistingTestOrg(uid);
        if (existing) {
            // 기관은 있는데 계정 연결만 끊긴 경우가 있으므로 연결은 항상 맞춰준다.
            await updateDoc(doc(db, 'users', uid), { organizationId: existing });
            return existing;
        }

        // createOrganizationAsSuperAdmin 은 status 를 'pending' 으로 고정한다(자가 승인 방지).
        // 승인 전환은 isSuperAdmin 으로만 열려 있는 update 경로에서 처리한다.
        const orgId = await createOrganizationAsSuperAdmin({
            name: SUPER_ADMIN_TEST_ORG_NAME,
            applicantUid: uid,
            applicantEmail: email,
            adminEmail: email,
            isTestOrg: true,
        });

        // 초대 코드는 서버 발급(regenerateInviteCode 콜러블 — superAdmin 은 어느 기관이든 발급 가능).
        await regenerateInviteCode(orgId);
        await updateOrganization(orgId, {
            status: 'approved',
            approvedAt: serverTimestamp() as unknown as Organization['approvedAt'],
        });

        await updateDoc(doc(db, 'users', uid), { organizationId: orgId });

        return orgId;
    } catch (error) {
        captureError(error as Error, { context: 'ensureSuperAdminTestOrg', uid });
        throw error;
    }
}
