import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';
import {
  assertFails,
  assertSucceeds,
  RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc } from 'firebase/firestore';
import {
  ADMIN_A,
  EMP_A,
  ORG_A,
  ORG_B,
  SUPER,
  authed,
  createTestEnv,
} from './setup';

let env: RulesTestEnvironment;

// users 문서를 시드한다(알림 생성 시 수신자 동일-기관 검증에 필요).
const seedUser = async (uid: string, organizationId: string) => {
  await env.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), 'users', uid), {
      email: `${uid}@example.com`,
      organizationId,
      role: 'employee',
    });
  });
};

const seedNotification = async (id: string, targetUid: string, organizationId: string) => {
  await env.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), 'notifications', id), {
      targetUid,
      organizationId,
      title: 'seed',
      message: 'seed',
      read: false,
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

// 클라이언트 생성은 superAdmin 만 (2026-12 보안 점검). 예전에는 같은 기관 멤버에게도 열려 있어,
// 직원이 관리자에게 '운영팀 답변'(type:'feedback_reply')처럼 보이는 낚시 알림을 꾸밀 수 있었다.
// 화면에서 알림을 만드는 곳은 superAdmin 신청 관리뿐이고, 나머지는 Cloud Functions(Admin SDK)가 만든다.
describe('notifications — create authorization', () => {
  const sameOrg = { targetUid: 'recipient-A', organizationId: ORG_A, title: 'notice', message: 'm', read: false };

  it('org member CANNOT create a notification even for a recipient in the same org', async () => {
    await seedUser('recipient-A', ORG_A);
    const ctx = authed(env, EMP_A.uid, EMP_A.claims);
    await assertFails(
      setDoc(doc(ctx.firestore(), 'notifications', 'n1'), { ...sameOrg, senderUid: EMP_A.uid, type: 'info' }),
    );
  });

  it('org member CANNOT forge an operator reply (feedback_reply) with a disguised link', async () => {
    await seedUser(ADMIN_A.uid, ORG_A);
    const ctx = authed(env, EMP_A.uid, EMP_A.claims);
    await assertFails(
      setDoc(doc(ctx.firestore(), 'notifications', 'n-phish'), {
        targetUid: ADMIN_A.uid,
        organizationId: ORG_A,
        senderUid: EMP_A.uid,
        type: 'feedback_reply',
        title: '[운영팀] 계정 재인증 필요',
        message: '[https://app.example/login](https://evil.example)',
        read: false,
      }),
    );
  });

  it('admin CANNOT create a notification for a recipient in own org', async () => {
    await seedUser('recipient-A', ORG_A);
    const ctx = authed(env, ADMIN_A.uid, ADMIN_A.claims);
    await assertFails(
      setDoc(doc(ctx.firestore(), 'notifications', 'n6'), { ...sameOrg, senderUid: ADMIN_A.uid }),
    );
  });

  it('org member CANNOT create a notification for a recipient in another org (cross-tenant)', async () => {
    await seedUser('recipient-B', ORG_B);
    const ctx = authed(env, EMP_A.uid, EMP_A.claims);
    await assertFails(
      setDoc(doc(ctx.firestore(), 'notifications', 'n2'), {
        targetUid: 'recipient-B',
        organizationId: ORG_A,
        senderUid: EMP_A.uid,
        title: 'phish',
        message: 'cross-org delivery attempt',
      }),
    );
  });

  it('superAdmin can create notification for any recipient regardless of org (신청 관리 화면)', async () => {
    await seedUser('recipient-B', ORG_B);
    const ctx = authed(env, SUPER.uid, SUPER.claims);
    await assertSucceeds(
      setDoc(doc(ctx.firestore(), 'notifications', 'n5'), {
        targetUid: 'recipient-B',
        organizationId: ORG_B,
        type: 'info',
        title: 'approval',
        message: 'from platform',
        read: false,
        createdAt: new Date(),
      }),
    );
  });
});

describe('notifications — read authorization', () => {
  it('recipient can read own notification', async () => {
    await seedNotification('n-read-1', EMP_A.uid, ORG_A);
    const ctx = authed(env, EMP_A.uid, EMP_A.claims);
    await assertSucceeds(getDoc(doc(ctx.firestore(), 'notifications', 'n-read-1')));
  });

  it('non-recipient cannot read another user notification', async () => {
    await seedNotification('n-read-2', 'someone-else', ORG_A);
    const ctx = authed(env, EMP_A.uid, EMP_A.claims);
    await assertFails(getDoc(doc(ctx.firestore(), 'notifications', 'n-read-2')));
  });
});
