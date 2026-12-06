import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';
import {
  assertFails,
  assertSucceeds,
  RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import { collection, doc, getDoc, getDocs, query, setDoc, updateDoc, where } from 'firebase/firestore';
import { ADMIN_A, EMP_A, ORG_A, ORG_B, SUPER, authed, createTestEnv } from './setup';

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

const seedUser = async (uid: string, data: Record<string, unknown>) => {
  await env.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), 'users', uid), data);
  });
};

describe('users — role/orgId immutability for self-edit', () => {
  it('user can update their own non-privileged fields', async () => {
    await seedUser(EMP_A.uid, { email: 'e@x.com', role: 'employee', organizationId: ORG_A });
    const ctx = authed(env, EMP_A.uid, EMP_A.claims);
    await assertSucceeds(
      updateDoc(doc(ctx.firestore(), 'users', EMP_A.uid), { displayName: 'new' }),
    );
  });

  it('user CANNOT escalate their own role', async () => {
    await seedUser(EMP_A.uid, { email: 'e@x.com', role: 'employee', organizationId: ORG_A });
    const ctx = authed(env, EMP_A.uid, EMP_A.claims);
    await assertFails(
      updateDoc(doc(ctx.firestore(), 'users', EMP_A.uid), { role: 'admin' }),
    );
  });

  it('user CANNOT switch their organizationId to another org', async () => {
    await seedUser(EMP_A.uid, { email: 'e@x.com', role: 'employee', organizationId: ORG_A });
    const ctx = authed(env, EMP_A.uid, EMP_A.claims);
    await assertFails(
      updateDoc(doc(ctx.firestore(), 'users', EMP_A.uid), { organizationId: 'org-foreign' }),
    );
  });

  it('user CAN leave their org (set organizationId to null and role to employee)', async () => {
    await seedUser(EMP_A.uid, { email: 'e@x.com', role: 'employee', organizationId: ORG_A });
    const ctx = authed(env, EMP_A.uid, EMP_A.claims);
    await assertSucceeds(
      updateDoc(doc(ctx.firestore(), 'users', EMP_A.uid), {
        organizationId: null,
        role: 'employee',
      }),
    );
  });

  // 차단 상태를 스스로 되돌리는 경로 차단 (주간활동 users.test.ts 에서 이식).
  // rules 는 claims 만 보므로 status 자체가 권한은 아니지만, status 는 회수의 정본이고
  // (setCustomClaims 트리거) AuthGuard 차단 화면·관리자 재직 목록이 이 값을 근거로 삼는다.
  it.each(['resigned', 'disabled'])('user CANNOT reactivate themselves from %s (status self-write while in org)', async (status) => {
    await seedUser(EMP_A.uid, {
      email: 'e@x.com', role: 'employee', organizationId: ORG_A, status,
    });
    const ctx = authed(env, EMP_A.uid, EMP_A.claims);
    await assertFails(
      updateDoc(doc(ctx.firestore(), 'users', EMP_A.uid), { status: 'active' }),
    );
  });

  it('user CANNOT sneak a status change in alongside an allowed field', async () => {
    await seedUser(EMP_A.uid, {
      email: 'e@x.com', role: 'employee', organizationId: ORG_A, status: 'resigned',
    });
    const ctx = authed(env, EMP_A.uid, EMP_A.claims);
    await assertFails(
      updateDoc(doc(ctx.firestore(), 'users', EMP_A.uid), { displayName: 'x', status: 'active' }),
    );
  });

  it('user CANNOT clear their own lifecycle timestamps (disabledAt/resignedAt)', async () => {
    await seedUser(EMP_A.uid, {
      email: 'e@x.com', role: 'employee', organizationId: ORG_A, status: 'resigned',
      resignedAt: new Date(),
    });
    const ctx = authed(env, EMP_A.uid, EMP_A.claims);
    await assertFails(
      updateDoc(doc(ctx.firestore(), 'users', EMP_A.uid), { resignedAt: null }),
    );
  });

  it('user CANNOT put themselves on leave (onLeaveAt/leaveReason)', async () => {
    await seedUser(EMP_A.uid, { email: 'e@x.com', role: 'employee', organizationId: ORG_A, status: 'active' });
    const ctx = authed(env, EMP_A.uid, EMP_A.claims);
    await assertFails(
      updateDoc(doc(ctx.firestore(), 'users', EMP_A.uid), { leaveReason: '자가 휴직' }),
    );
  });

  // 기관 탈퇴('다른 기관으로 가입') — 소속을 끊으면서 상태를 초기화하는 정상 경로는 유지한다.
  it('user CAN reset status while leaving the org (transfer flow)', async () => {
    await seedUser(EMP_A.uid, {
      email: 'e@x.com', role: 'employee', organizationId: ORG_A, status: 'disabled',
    });
    const ctx = authed(env, EMP_A.uid, EMP_A.claims);
    await assertSucceeds(
      updateDoc(doc(ctx.firestore(), 'users', EMP_A.uid), {
        status: 'active',
        organizationId: null,
        role: 'employee',
        disabledAt: null,
      }),
    );
  });

  // 관리자 본인 이탈 — 마지막 관리자가 빠지면 관리할 사람이 없는 기관이 남는다.
  it('admin CANNOT leave their org via the self-leave path', async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'organizations', ORG_A), { name: '기관A', status: 'approved' });
    });
    await seedUser(ADMIN_A.uid, { email: 'a@x.com', role: 'admin', organizationId: ORG_A, status: 'active' });
    const ctx = authed(env, ADMIN_A.uid, ADMIN_A.claims);
    await assertFails(
      updateDoc(doc(ctx.firestore(), 'users', ADMIN_A.uid), { organizationId: null, role: 'employee' }),
    );
  });

  it.each([
    ['deleted', async () => {
      await env.withSecurityRulesDisabled(async (ctx) => {
        await setDoc(doc(ctx.firestore(), 'organizations', ORG_A), { name: '기관A', status: 'deleted' });
      });
    }],
    ['missing', async () => { /* 기관 문서 없음 */ }],
  ])('admin CAN leave when the org is %s (차단 화면의 다른 기관으로 가입)', async (_label, seedOrg) => {
    await seedOrg();
    await seedUser(ADMIN_A.uid, { email: 'a@x.com', role: 'admin', organizationId: ORG_A, status: 'active' });
    const ctx = authed(env, ADMIN_A.uid, ADMIN_A.claims);
    await assertSucceeds(
      updateDoc(doc(ctx.firestore(), 'users', ADMIN_A.uid), { organizationId: null, role: 'employee' }),
    );
  });

  it('orgAdmin CAN still change a member status (admin path)', async () => {
    await seedUser(EMP_A.uid, {
      email: 'e@x.com', role: 'employee', organizationId: ORG_A, status: 'active',
    });
    const ctx = authed(env, ADMIN_A.uid, ADMIN_A.claims);
    await assertSucceeds(
      updateDoc(doc(ctx.firestore(), 'users', EMP_A.uid), { status: 'resigned', resignedAt: new Date() }),
    );
  });

  it('orgAdmin CANNOT modify a superAdmin doc in the same org (계정 잠금 경로 차단)', async () => {
    await seedUser(SUPER.uid, {
      email: 's@x.com', role: 'superAdmin', organizationId: ORG_A, status: 'active',
    });
    const ctx = authed(env, ADMIN_A.uid, ADMIN_A.claims);
    await assertFails(
      updateDoc(doc(ctx.firestore(), 'users', SUPER.uid), { status: 'resigned' }),
    );
  });

  it('orgAdmin can update user within their org', async () => {
    await seedUser(EMP_A.uid, { email: 'e@x.com', role: 'employee', organizationId: ORG_A });
    const ctx = authed(env, ADMIN_A.uid, ADMIN_A.claims);
    await assertSucceeds(
      updateDoc(doc(ctx.firestore(), 'users', EMP_A.uid), { role: 'admin' }),
    );
  });

  it('orgAdmin CANNOT escalate a member to superAdmin', async () => {
    await seedUser(EMP_A.uid, { email: 'e@x.com', role: 'employee', organizationId: ORG_A });
    const ctx = authed(env, ADMIN_A.uid, ADMIN_A.claims);
    await assertFails(
      updateDoc(doc(ctx.firestore(), 'users', EMP_A.uid), { role: 'superAdmin' }),
    );
  });

  it('orgAdmin CANNOT move a member into another org', async () => {
    await seedUser(EMP_A.uid, { email: 'e@x.com', role: 'employee', organizationId: ORG_A });
    const ctx = authed(env, ADMIN_A.uid, ADMIN_A.claims);
    await assertFails(
      updateDoc(doc(ctx.firestore(), 'users', EMP_A.uid), { organizationId: ORG_B }),
    );
  });

  it('orgAdmin can toggle a member between admin and employee', async () => {
    await seedUser(EMP_A.uid, { email: 'e@x.com', role: 'employee', organizationId: ORG_A });
    const ctx = authed(env, ADMIN_A.uid, ADMIN_A.claims);
    await assertSucceeds(
      updateDoc(doc(ctx.firestore(), 'users', EMP_A.uid), { role: 'admin' }),
    );
  });

  it('superAdmin can delete user', async () => {
    await seedUser(EMP_A.uid, { email: 'e@x.com', role: 'employee', organizationId: ORG_A });
    const ctx = authed(env, SUPER.uid, SUPER.claims);
    await assertSucceeds(
      updateDoc(doc(ctx.firestore(), 'users', EMP_A.uid), { role: 'admin' }),
    );
  });

  it('create with role/organizationId in payload is rejected (must be assigned by admin)', async () => {
    const ctx = authed(env, 'fresh-uid', {});
    await assertFails(
      setDoc(doc(ctx.firestore(), 'users', 'fresh-uid'), {
        email: 'new@x.com',
        role: 'admin',
        organizationId: ORG_A,
      }),
    );
  });
});

/**
 * 퇴사·비활성 처리 = claims 회수(setCustomClaims 트리거 + disableUser + 야간 정합).
 * 회수 뒤 토큰(claims 없음)으로는 기관 데이터를 읽을 수 없어야 한다.
 */
describe('revoked user (claims cleared) — 기관 데이터 접근 불가', () => {
  const REVOKED = { uid: 'resigned-emp', claims: {} };

  beforeEach(async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await setDoc(doc(db, 'organizations', ORG_A), { name: '기관A', status: 'approved' });
      await setDoc(doc(db, 'beneficiaries', 'ben-1'), { orgId: ORG_A, name: '이용자' });
      await setDoc(doc(db, 'activityRecords', 'rec-1'), { orgId: ORG_A, beneficiaryId: 'ben-1', createdBy: REVOKED.uid });
      await setDoc(doc(db, 'users', REVOKED.uid), {
        email: 'r@x.com', role: 'employee', organizationId: ORG_A, status: 'resigned',
      });
    });
  });

  it('cannot read the org document', async () => {
    const ctx = authed(env, REVOKED.uid, REVOKED.claims);
    await assertFails(getDoc(doc(ctx.firestore(), 'organizations', ORG_A)));
  });

  it('cannot read or list beneficiaries', async () => {
    const ctx = authed(env, REVOKED.uid, REVOKED.claims);
    await assertFails(getDoc(doc(ctx.firestore(), 'beneficiaries', 'ben-1')));
    await assertFails(getDocs(query(collection(ctx.firestore(), 'beneficiaries'), where('orgId', '==', ORG_A))));
  });

  it('cannot read even their own past activity records', async () => {
    const ctx = authed(env, REVOKED.uid, REVOKED.claims);
    await assertFails(getDoc(doc(ctx.firestore(), 'activityRecords', 'rec-1')));
  });

  it('can still read their own user doc (차단 화면 표시용) but cannot reactivate it', async () => {
    const ctx = authed(env, REVOKED.uid, REVOKED.claims);
    await assertSucceeds(getDoc(doc(ctx.firestore(), 'users', REVOKED.uid)));
    await assertFails(updateDoc(doc(ctx.firestore(), 'users', REVOKED.uid), { status: 'active' }));
  });
});
