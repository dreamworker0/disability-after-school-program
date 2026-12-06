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

describe('notifications — create authorization', () => {
  it('org member can create notification for a recipient in the same org', async () => {
    await seedUser('recipient-A', ORG_A);
    const ctx = authed(env, EMP_A.uid, EMP_A.claims);
    await assertSucceeds(
      setDoc(doc(ctx.firestore(), 'notifications', 'n1'), {
        targetUid: 'recipient-A',
        organizationId: ORG_A,
        senderUid: EMP_A.uid,
        title: 'hi',
        message: 'same-org',
      }),
    );
  });

  it('org member CANNOT create notification for a recipient in another org (cross-tenant)', async () => {
    // 수신자는 ORG_B 소속인데 발신자(EMP_A, ORG_A)가 자기 org로 태깅해 꽂으려는 시도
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

  it('org member CANNOT create notification for an unknown recipient uid', async () => {
    const ctx = authed(env, EMP_A.uid, EMP_A.claims);
    await assertFails(
      setDoc(doc(ctx.firestore(), 'notifications', 'n3'), {
        targetUid: 'ghost-uid',
        organizationId: ORG_A,
        senderUid: EMP_A.uid,
        title: 'x',
        message: 'no such user',
      }),
    );
  });

  it('org member CANNOT spoof organizationId of another org', async () => {
    await seedUser('recipient-B', ORG_B);
    const ctx = authed(env, EMP_A.uid, EMP_A.claims);
    await assertFails(
      setDoc(doc(ctx.firestore(), 'notifications', 'n4'), {
        targetUid: 'recipient-B',
        organizationId: ORG_B,
        senderUid: EMP_A.uid,
        title: 'x',
        message: 'foreign org tag',
      }),
    );
  });

  it('superAdmin can create notification for any recipient regardless of org', async () => {
    await seedUser('recipient-B', ORG_B);
    const ctx = authed(env, SUPER.uid, SUPER.claims);
    await assertSucceeds(
      setDoc(doc(ctx.firestore(), 'notifications', 'n5'), {
        targetUid: 'recipient-B',
        organizationId: ORG_B,
        title: 'approval',
        message: 'from platform',
      }),
    );
  });

  it('admin can create notification for a recipient in own org', async () => {
    await seedUser('recipient-A', ORG_A);
    const ctx = authed(env, ADMIN_A.uid, ADMIN_A.claims);
    await assertSucceeds(
      setDoc(doc(ctx.firestore(), 'notifications', 'n6'), {
        targetUid: 'recipient-A',
        organizationId: ORG_A,
        senderUid: ADMIN_A.uid,
        title: 'notice',
        message: 'team announcement',
      }),
    );
  });
});

// 발신자 위장·필드 주입 — 같은 기관 안에서도 '관리자가 보낸 공지'로 꾸며 링크를 누르게 하는 경로다.
// (주간활동 6555cea. 위 정상 경로 테스트는 assertion 을 뒤집지 않고 payload 에 senderUid 만 더했다)
describe('notifications — 발신자 고정·필드 화이트리스트', () => {
  const base = { targetUid: 'recipient-A', organizationId: ORG_A, title: 'notice', message: 'm' };

  it('org member CANNOT spoof senderUid as another user', async () => {
    await seedUser('recipient-A', ORG_A);
    const ctx = authed(env, EMP_A.uid, EMP_A.claims);
    await assertFails(
      setDoc(doc(ctx.firestore(), 'notifications', 'n-spoof'), { ...base, senderUid: ADMIN_A.uid }),
    );
  });

  it('org member CANNOT omit senderUid', async () => {
    await seedUser('recipient-A', ORG_A);
    const ctx = authed(env, EMP_A.uid, EMP_A.claims);
    await assertFails(setDoc(doc(ctx.firestore(), 'notifications', 'n-nosender'), base));
  });

  it('org member CANNOT inject fields outside the schema', async () => {
    await seedUser('recipient-A', ORG_A);
    const ctx = authed(env, EMP_A.uid, EMP_A.claims);
    await assertFails(
      setDoc(doc(ctx.firestore(), 'notifications', 'n-inject'), {
        ...base,
        senderUid: EMP_A.uid,
        isOfficial: true,
      }),
    );
  });

  it('createNotification 형태(senderUid·read·createdAt 포함)는 허용', async () => {
    await seedUser('recipient-A', ORG_A);
    const ctx = authed(env, EMP_A.uid, EMP_A.claims);
    await assertSucceeds(
      setDoc(doc(ctx.firestore(), 'notifications', 'n-ok'), {
        ...base,
        type: 'info',
        senderUid: EMP_A.uid,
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
