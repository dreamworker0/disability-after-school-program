/**
 * superAdmin 의 기관 업무 데이터 읽기 — 결정 29-C (2026-10-18, role-based-access §2.1).
 *
 * 업무 컬렉션 10종의 read 에서 `isSuperAdmin()` 을 뺐다. 고정하는 것은 세 가지다:
 *  1. **기관이 없는 superAdmin(플랫폼 운영자)은 어느 기관의 업무 데이터도 읽지 못한다** —
 *     문서 단건(get)과 목록(list) 모두. superAdmin 화면은 이 데이터를 조회하지 않는다.
 *  2. **슈퍼관리자 테스트 기관은 그대로 동작한다** — 테스트 기관을 만들면 superAdmin 의 claims
 *     orgId 가 그 기관이 되어(superAdminTestOrg.ts → setCustomClaims) isOrgMember 로 읽힌다.
 *  3. 그 상태로도 **다른 기관** 데이터는 읽지 못한다.
 *
 * 서버·백업·통계 집계는 Admin SDK 라 규칙과 무관하므로 여기서 다루지 않는다.
 * (주간활동 앱 tests/firestore-rules/superAdminBusinessRead.test.ts 에서 이식 — 방과후의
 *  hourHistories 목록 규칙은 orgId 필터 쿼리를 요구하므로 목록 조회에 where 를 둔다)
 */
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';
import {
  assertFails,
  assertSucceeds,
  RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import { collection, doc, getDoc, getDocs, query, setDoc, where } from 'firebase/firestore';
import { ADMIN_A, ORG_A, ORG_B, SUPER, authed, createTestEnv } from './setup';

let env: RulesTestEnvironment;

/** 자기 기관(ORG_A)에 소속된 superAdmin — 테스트 기관 경로 */
const SUPER_IN_A = { uid: 'super-in-A', claims: { role: 'superAdmin' as const, orgId: ORG_A } };

/** 컬렉션 → 기관 격리 필드 (AGENTS_SHARED §4) */
const BUSINESS_COLLECTIONS: Array<{ name: string; field: 'orgId' | 'organizationId' }> = [
  { name: 'beneficiaries', field: 'orgId' },
  { name: 'beneficiaryMonthlyActivities', field: 'orgId' },
  { name: 'groups', field: 'orgId' },
  { name: 'classMatchings', field: 'organizationId' },
  { name: 'programs', field: 'orgId' },
  { name: 'activityPlans', field: 'orgId' },
  { name: 'activityRecords', field: 'orgId' },
  { name: 'voucherPayments', field: 'orgId' },
  { name: 'substituteStaff', field: 'orgId' },
];

beforeAll(async () => {
  env = await createTestEnv();
});

afterAll(async () => {
  await env?.cleanup();
});

beforeEach(async () => {
  await env.clearFirestore();
});

const seed = async (path: string, data: Record<string, unknown>) => {
  await env.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), path), data);
  });
};

describe.each(BUSINESS_COLLECTIONS)('$name — superAdmin read (29-C)', ({ name, field }) => {
  beforeEach(async () => {
    await seed(`${name}/doc-a`, { [field]: ORG_A, name: 'A 기관 문서' });
    await seed(`${name}/doc-b`, { [field]: ORG_B, name: 'B 기관 문서' });
  });

  const listOf = (ctx: ReturnType<typeof authed>, orgId: string) =>
    getDocs(query(collection(ctx.firestore(), name), where(field, '==', orgId)));

  it('기관이 없는 superAdmin 은 문서를 읽을 수 없다', async () => {
    const ctx = authed(env, SUPER.uid, SUPER.claims);
    await assertFails(getDoc(doc(ctx.firestore(), name, 'doc-a')));
  });

  it('기관이 없는 superAdmin 은 목록을 조회할 수 없다', async () => {
    const ctx = authed(env, SUPER.uid, SUPER.claims);
    await assertFails(listOf(ctx, ORG_A));
  });

  it('테스트 기관(자기 기관 소속 superAdmin)은 자기 기관 문서·목록을 읽는다', async () => {
    const ctx = authed(env, SUPER_IN_A.uid, SUPER_IN_A.claims);
    await assertSucceeds(getDoc(doc(ctx.firestore(), name, 'doc-a')));
    await assertSucceeds(listOf(ctx, ORG_A));
  });

  it('테스트 기관 상태로도 다른 기관 문서·목록은 읽지 못한다', async () => {
    const ctx = authed(env, SUPER_IN_A.uid, SUPER_IN_A.claims);
    await assertFails(getDoc(doc(ctx.firestore(), name, 'doc-b')));
    await assertFails(listOf(ctx, ORG_B));
  });

  it('같은 기관 admin 은 그대로 읽는다 (대조군)', async () => {
    const ctx = authed(env, ADMIN_A.uid, ADMIN_A.claims);
    await assertSucceeds(getDoc(doc(ctx.firestore(), name, 'doc-a')));
  });
});

describe('beneficiaries/{id}/hourHistories — superAdmin read (29-C)', () => {
  const historiesOf = (ctx: ReturnType<typeof authed>, benId: string, orgId: string) =>
    getDocs(query(collection(ctx.firestore(), `beneficiaries/${benId}/hourHistories`), where('orgId', '==', orgId)));

  beforeEach(async () => {
    await seed('beneficiaries/ben-a', { orgId: ORG_A, name: 'A 이용자' });
    await seed('beneficiaries/ben-a/hourHistories/2026-10', { orgId: ORG_A, allottedHours: 66 });
    await seed('beneficiaries/ben-b', { orgId: ORG_B, name: 'B 이용자' });
    await seed('beneficiaries/ben-b/hourHistories/2026-10', { orgId: ORG_B, allottedHours: 66 });
  });

  it('기관이 없는 superAdmin 은 이력 문서·목록을 읽을 수 없다', async () => {
    const ctx = authed(env, SUPER.uid, SUPER.claims);
    await assertFails(getDoc(doc(ctx.firestore(), 'beneficiaries/ben-a/hourHistories/2026-10')));
    await assertFails(historiesOf(ctx, 'ben-a', ORG_A));
  });

  it('테스트 기관은 자기 기관 이용자의 이력을 읽는다 (이용자 삭제가 이 목록을 훑는다)', async () => {
    const ctx = authed(env, SUPER_IN_A.uid, SUPER_IN_A.claims);
    await assertSucceeds(getDoc(doc(ctx.firestore(), 'beneficiaries/ben-a/hourHistories/2026-10')));
    await assertSucceeds(historiesOf(ctx, 'ben-a', ORG_A));
  });

  it('테스트 기관 상태로도 다른 기관 이용자의 이력은 읽지 못한다', async () => {
    const ctx = authed(env, SUPER_IN_A.uid, SUPER_IN_A.claims);
    await assertFails(getDoc(doc(ctx.firestore(), 'beneficiaries/ben-b/hourHistories/2026-10')));
    await assertFails(historiesOf(ctx, 'ben-b', ORG_B));
  });
});
