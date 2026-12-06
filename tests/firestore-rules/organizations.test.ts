import { afterAll, beforeAll, beforeEach, describe } from 'vitest';
import {
  assertFails,
  assertSucceeds,
  RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import { doc, setDoc, updateDoc } from 'firebase/firestore';
import {
  ADMIN_A,
  ADMIN_B,
  EMP_A,
  ORG_A,
  SUPER,
  anon,
  authed,
  createTestEnv,
} from './setup';

let env: RulesTestEnvironment;

// 승인된 기관 문서를 시드한다.
const seedOrg = async (orgId: string, applicantUid: string) => {
  await env.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), 'organizations', orgId), {
      name: '기존기관',
      status: 'approved',
      applicantUid,
      inviteCode: 'OLDCDE',
      aiVerified: true,
      createdAt: new Date(),
    });
  });
};

beforeAll(async () => {
  env = await createTestEnv();
});

afterAll(async () => {
  await env?.cleanup();
});

beforeEach(async () => {
  await env.clearFirestore();
});

/**
 * 기관 문서는 submitOrgApplication(Admin SDK)만 만든다 — 클라이언트 생성은 status 값과 무관하게 막힌다.
 * 예전 규칙(name·applicantUid만 검사)으로는 승인 심사 우회·임의 번호 알림톡 발송·운영자 알림 스팸이 가능했다.
 * (통합돌봄 앱 tests/firestore-rules/organizations.test.ts 에서 이식)
 */
describe('organizations — client create is closed', () => {
  const NEW_ORG = 'org-new';
  const USER = { uid: 'user-x', claims: {} };

  it('signed-in user CANNOT create a self-approved org with an invite code', async () => {
    const ctx = authed(env, USER.uid, USER.claims);
    await assertFails(
      setDoc(doc(ctx.firestore(), 'organizations', NEW_ORG), {
        name: '가짜기관',
        applicantUid: USER.uid,
        status: 'approved',
        inviteCode: 'EVIL01',
      }),
    );
  });

  it('signed-in user CANNOT create a pending org with a forged OCR result', async () => {
    const ctx = authed(env, USER.uid, USER.claims);
    await assertFails(
      setDoc(doc(ctx.firestore(), 'organizations', NEW_ORG), {
        name: '가짜기관',
        applicantUid: USER.uid,
        status: 'pending',
        applicantPhone: '010-9999-9999',
        uniqueNumberImageUrl: 'organizations/org-new/uniqueNumberImage.jpg',
        aiVerifyDetail: { documentType: '고유번호증', nameMatch: true, extractedName: '가짜기관', uniqueNumber: '000-00-00000' },
      }),
    );
  });

  it('signed-in user CANNOT create a rejected org (임의 번호 반려 알림톡 경로)', async () => {
    const ctx = authed(env, USER.uid, USER.claims);
    await assertFails(
      setDoc(doc(ctx.firestore(), 'organizations', NEW_ORG), {
        name: '가짜기관',
        applicantUid: USER.uid,
        status: 'rejected',
        applicantPhone: '010-9999-9999',
        rejectionReason: '공격자 문구',
      }),
    );
  });

  it('signed-in user CANNOT create even a minimal pending org', async () => {
    const ctx = authed(env, USER.uid, USER.claims);
    await assertFails(
      setDoc(doc(ctx.firestore(), 'organizations', NEW_ORG), {
        name: '신청기관',
        applicantUid: USER.uid,
        status: 'pending',
      }),
    );
  });

  it('anonymous user CANNOT create an org', async () => {
    await assertFails(
      setDoc(doc(anon(env).firestore(), 'organizations', NEW_ORG), {
        name: '신청기관',
        applicantUid: 'anonymous-app',
        status: 'pending',
      }),
    );
  });

  it('org admin / employee CANNOT create another org', async () => {
    for (const who of [ADMIN_A, EMP_A]) {
      const ctx = authed(env, who.uid, who.claims);
      await assertFails(
        setDoc(doc(ctx.firestore(), 'organizations', NEW_ORG), {
          name: '두번째기관',
          applicantUid: who.uid,
          status: 'approved',
        }),
      );
    }
  });

  it('superAdmin CAN create an org (테스트 기관 생성 — superAdminTestOrg.ts)', async () => {
    const ctx = authed(env, SUPER.uid, SUPER.claims);
    await assertSucceeds(
      setDoc(doc(ctx.firestore(), 'organizations', NEW_ORG), {
        name: '테스트00기관',
        applicantUid: SUPER.uid,
        isTestOrg: true,
        status: 'pending',
      }),
    );
  });
});

describe('organizations — admin update field guard', () => {
  it('admin can update own org operational field (name)', async () => {
    await seedOrg(ORG_A, 'applicant-A');
    const ctx = authed(env, ADMIN_A.uid, ADMIN_A.claims);
    await assertSucceeds(
      updateDoc(doc(ctx.firestore(), 'organizations', ORG_A), { name: '새이름' }),
    );
  });

  // 초대코드 가로채기: admin 이 inviteCode 를 임의 값(예: 다른 기관 코드)으로 쓰면 그 코드로 가입하려던
  // 피해 기관 직원이 공격자 기관으로 들어간다. 재발급은 regenerateInviteCode 콜러블(서버)만 한다.
  // (예전 이 테스트는 'admin can regenerate inviteCode' 를 정상 동작으로 검사했다 — 지금은 거부가 정답)
  it('admin CANNOT set inviteCode directly (초대코드 가로채기 차단)', async () => {
    await seedOrg(ORG_A, 'applicant-A');
    const ctx = authed(env, ADMIN_A.uid, ADMIN_A.claims);
    await assertFails(
      updateDoc(doc(ctx.firestore(), 'organizations', ORG_A), { inviteCode: 'VICTIM' }),
    );
  });

  it('admin CANNOT sneak inviteCode in alongside an allowed field', async () => {
    await seedOrg(ORG_A, 'applicant-A');
    const ctx = authed(env, ADMIN_A.uid, ADMIN_A.claims);
    await assertFails(
      updateDoc(doc(ctx.firestore(), 'organizations', ORG_A), { name: '새이름', inviteCode: 'VICTIM' }),
    );
  });

  it('admin CANNOT forge inviteCodeIssuedAt', async () => {
    await seedOrg(ORG_A, 'applicant-A');
    const ctx = authed(env, ADMIN_A.uid, ADMIN_A.claims);
    await assertFails(
      updateDoc(doc(ctx.firestore(), 'organizations', ORG_A), { inviteCodeIssuedAt: new Date() }),
    );
  });

  it('superAdmin CAN set inviteCode (운영 지원)', async () => {
    await seedOrg(ORG_A, 'applicant-A');
    const ctx = authed(env, SUPER.uid, SUPER.claims);
    await assertSucceeds(
      updateDoc(doc(ctx.firestore(), 'organizations', ORG_A), { inviteCode: 'NEWCDE' }),
    );
  });

  it('admin CANNOT change lifecycle status (self-approve / un-delete)', async () => {
    await seedOrg(ORG_A, 'applicant-A');
    const ctx = authed(env, ADMIN_A.uid, ADMIN_A.claims);
    await assertFails(
      updateDoc(doc(ctx.firestore(), 'organizations', ORG_A), { status: 'deleted' }),
    );
  });

  it('admin CANNOT forge OCR verification result (aiVerified)', async () => {
    await seedOrg(ORG_A, 'applicant-A');
    const ctx = authed(env, ADMIN_A.uid, ADMIN_A.claims);
    // 시드값(true)과 다른 값으로 바꿔 diff 가 변경을 감지하도록 한다.
    await assertFails(
      updateDoc(doc(ctx.firestore(), 'organizations', ORG_A), { aiVerified: false }),
    );
  });

  it('admin CANNOT rewrite consent record (약관 동의 증빙 위조)', async () => {
    await seedOrg(ORG_A, 'applicant-A');
    const ctx = authed(env, ADMIN_A.uid, ADMIN_A.claims);
    // 동의 기록은 submitOrgApplication 이 서버 시각으로 남기는 증빙이다.
    // 기관 admin 이 사후에 버전·시각을 갈아끼우면 증빙 가치가 사라진다.
    await assertFails(
      updateDoc(doc(ctx.firestore(), 'organizations', ORG_A), {
        consents: {
          terms: { agreed: true, version: '1999-01-01', agreedAt: new Date() },
          privacy: { agreed: true, version: '1999-01-01', agreedAt: new Date() },
        },
      }),
    );
  });

  it('admin CANNOT tamper lifecycle timestamps (approvedAt)', async () => {
    await seedOrg(ORG_A, 'applicant-A');
    const ctx = authed(env, ADMIN_A.uid, ADMIN_A.claims);
    await assertFails(
      updateDoc(doc(ctx.firestore(), 'organizations', ORG_A), { approvedAt: new Date() }),
    );
  });

  // 자동승인 트리거는 같은 uniqueNumber 가 pending/approved 기관에 있으면 멈춘다 — admin 이 남의
  // 고유번호를 자기 기관에 써 넣으면 그 진짜 기관의 신청이 수동 심사에 묶인다. (주간활동 9227b4b)
  it.each([
    ['uniqueNumber', '123-82-45678'],
    ['uniqueNumberImageUrl', 'organizations/other/uniqueNumberImage.jpg'],
  ])('admin CANNOT change verification field %s', async (field, value) => {
    await seedOrg(ORG_A, 'applicant-A');
    const ctx = authed(env, ADMIN_A.uid, ADMIN_A.claims);
    await assertFails(
      updateDoc(doc(ctx.firestore(), 'organizations', ORG_A), { [field]: value }),
    );
  });

  it('admin CANNOT sneak uniqueNumber in alongside a settings save', async () => {
    await seedOrg(ORG_A, 'applicant-A');
    const ctx = authed(env, ADMIN_A.uid, ADMIN_A.claims);
    await assertFails(
      updateDoc(doc(ctx.firestore(), 'organizations', ORG_A), { name: '새이름', uniqueNumber: '123-82-45678' }),
    );
  });

  it('admin CAN still edit address (기관 설정 운영 필드)', async () => {
    await seedOrg(ORG_A, 'applicant-A');
    const ctx = authed(env, ADMIN_A.uid, ADMIN_A.claims);
    await assertSucceeds(
      updateDoc(doc(ctx.firestore(), 'organizations', ORG_A), { address: '서울시 어딘가' }),
    );
  });

  it('superAdmin CAN still set uniqueNumber (AI 재분석)', async () => {
    await seedOrg(ORG_A, 'applicant-A');
    const ctx = authed(env, SUPER.uid, SUPER.claims);
    await assertSucceeds(
      updateDoc(doc(ctx.firestore(), 'organizations', ORG_A), { uniqueNumber: '123-82-45678' }),
    );
  });

  it('admin of another org CANNOT update org A', async () => {
    await seedOrg(ORG_A, 'applicant-A');
    const ctx = authed(env, ADMIN_B.uid, ADMIN_B.claims);
    await assertFails(
      updateDoc(doc(ctx.firestore(), 'organizations', ORG_A), { name: 'hijack' }),
    );
  });

  it('employee CANNOT update org operational field', async () => {
    await seedOrg(ORG_A, 'applicant-A');
    const ctx = authed(env, EMP_A.uid, EMP_A.claims);
    await assertFails(
      updateDoc(doc(ctx.firestore(), 'organizations', ORG_A), { name: 'emp-edit' }),
    );
  });

  it('superAdmin CAN change lifecycle status', async () => {
    await seedOrg(ORG_A, 'applicant-A');
    const ctx = authed(env, SUPER.uid, SUPER.claims);
    await assertSucceeds(
      updateDoc(doc(ctx.firestore(), 'organizations', ORG_A), { status: 'deleted' }),
    );
  });
});

/**
 * 온보딩·운영 가이드의 '닫음/완료' 표시는 기기가 아니라 기관 문서에 둔다
 * (담당자가 바뀌어도, 브라우저를 지워도 같아야 하는 조직 단위 사실이라서).
 * 그러려면 기관 admin 이 그 필드를 실제로 쓸 수 있어야 한다 — 여기서 고정한다.
 */
describe('organizations — 가이드 표시 상태 필드', () => {
  it('admin은 운영 가이드 완료 월을 기록할 수 있다', async () => {
    await seedOrg(ORG_A, 'applicant-A');
    const ctx = authed(env, ADMIN_A.uid, ADMIN_A.claims);
    await assertSucceeds(
      updateDoc(doc(ctx.firestore(), 'organizations', ORG_A), {
        workflowGuideCompletedYearMonth: '2026-08',
      }),
    );
  });

  it('admin은 시작 가이드 닫음 월을 기록할 수 있다', async () => {
    await seedOrg(ORG_A, 'applicant-A');
    const ctx = authed(env, ADMIN_A.uid, ADMIN_A.claims);
    await assertSucceeds(
      updateDoc(doc(ctx.firestore(), 'organizations', ORG_A), {
        onboardingDismissedYearMonth: '2026-08',
      }),
    );
  });

  it('타 기관 admin은 그 필드를 쓸 수 없다', async () => {
    await seedOrg(ORG_A, 'applicant-A');
    const ctx = authed(env, ADMIN_B.uid, ADMIN_B.claims);
    await assertFails(
      updateDoc(doc(ctx.firestore(), 'organizations', ORG_A), {
        onboardingDismissedYearMonth: '2026-08',
      }),
    );
  });
});
