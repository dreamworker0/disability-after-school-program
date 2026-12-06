import { afterAll, beforeAll, beforeEach, describe } from 'vitest';
import {
  assertFails,
  assertSucceeds,
  RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc } from 'firebase/firestore';
import {
  EMP_A,
  ORG_A,
  SUPER,
  authed,
  createTestEnv,
} from './setup';

let env: RulesTestEnvironment;

beforeAll(async () => {
  env = await createTestEnv();
});

afterAll(async () => {
  await env?.cleanup();
});

beforeEach(async () => {
  await env.clearFirestore();
});

describe('feedbacks — create authorization', () => {
  it('signed-in user can create feedback authored by themselves with allowed keys', async () => {
    const ctx = authed(env, EMP_A.uid, EMP_A.claims);
    await assertSucceeds(
      setDoc(doc(ctx.firestore(), 'feedbacks', 'f1'), {
        authorUid: EMP_A.uid,
        message: '의견입니다',
        imageUrls: [],
        userEmail: 'emp-a@example.com',
        userName: '직원A',
        organizationId: ORG_A,
        status: 'unread',
        createdAt: new Date(),
      }),
    );
  });

  it('user CANNOT create feedback spoofing another author', async () => {
    const ctx = authed(env, EMP_A.uid, EMP_A.claims);
    await assertFails(
      setDoc(doc(ctx.firestore(), 'feedbacks', 'f2'), {
        authorUid: 'someone-else',
        message: '사칭 시도',
        organizationId: ORG_A,
        status: 'unread',
        createdAt: new Date(),
      }),
    );
  });

  it('user CANNOT inject disallowed keys', async () => {
    const ctx = authed(env, EMP_A.uid, EMP_A.claims);
    await assertFails(
      setDoc(doc(ctx.firestore(), 'feedbacks', 'f3'), {
        authorUid: EMP_A.uid,
        message: '필드 주입',
        status: 'unread',
        createdAt: new Date(),
        reply: '관리자 답변 위조', // superAdmin 전용 필드 — 허용 목록 외
      }),
    );
  });

  it('anonymous (unauthenticated) cannot create feedback', async () => {
    const ctx = env.unauthenticatedContext();
    await assertFails(
      setDoc(doc(ctx.firestore(), 'feedbacks', 'f4'), {
        authorUid: 'anon',
        message: 'x',
        status: 'unread',
        createdAt: new Date(),
      }),
    );
  });
});

describe('feedbacks — read authorization', () => {
  const seedFeedback = async (id: string) => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'feedbacks', id), {
        authorUid: EMP_A.uid,
        message: 'seed',
        status: 'unread',
        createdAt: new Date(),
      });
    });
  };

  it('author (non-superAdmin) CANNOT read feedbacks', async () => {
    await seedFeedback('fr1');
    const ctx = authed(env, EMP_A.uid, EMP_A.claims);
    await assertFails(getDoc(doc(ctx.firestore(), 'feedbacks', 'fr1')));
  });

  it('superAdmin CAN read feedbacks', async () => {
    await seedFeedback('fr2');
    const ctx = authed(env, SUPER.uid, SUPER.claims);
    await assertSucceeds(getDoc(doc(ctx.firestore(), 'feedbacks', 'fr2')));
  });
});
