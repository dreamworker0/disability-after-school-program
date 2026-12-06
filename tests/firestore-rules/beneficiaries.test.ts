import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';
import {
  assertFails,
  assertSucceeds,
  RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  setDoc,
  updateDoc,
  deleteDoc,
  where,
} from 'firebase/firestore';
import {
  ADMIN_A,
  ADMIN_B,
  EMP_A,
  ORG_A,
  ORG_B,
  SUPER,
  authed,
  createTestEnv,
} from './setup';

let env: RulesTestEnvironment;

const seedBeneficiary = async (orgId: string, id: string) => {
  await env.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), 'beneficiaries', id), {
      orgId,
      name: 'seed',
      createdAt: new Date(),
    });
    // organizations doc with employeeMenuPermissions (canWriteMenu 의존)
    await setDoc(doc(ctx.firestore(), 'organizations', orgId), {
      name: `org ${orgId}`,
      status: 'active',
      employeeMenuPermissions: {
        beneficiaries: 'write',
      },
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

describe('beneficiaries — cross-org isolation', () => {
  it('admin of org A can read own org beneficiary', async () => {
    await seedBeneficiary(ORG_A, 'ben-1');
    const ctx = authed(env, ADMIN_A.uid, ADMIN_A.claims);
    await assertSucceeds(getDoc(doc(ctx.firestore(), 'beneficiaries', 'ben-1')));
  });

  it('admin of org B cannot read org A beneficiary', async () => {
    await seedBeneficiary(ORG_A, 'ben-1');
    const ctx = authed(env, ADMIN_B.uid, ADMIN_B.claims);
    await assertFails(getDoc(doc(ctx.firestore(), 'beneficiaries', 'ben-1')));
  });

  // 2026-10-18 결정(29-C): superAdmin 은 기관 업무 데이터를 읽지 않는다. 예전에는 이 테스트가
  // 허용을 고정했다 — superAdmin 화면은 이 데이터를 조회하지 않아 기능 영향이 없다.
  // 테스트 기관(자기 기관 소속 superAdmin)은 superAdminBusinessRead.test.ts 가 따로 고정한다.
  it('superAdmin CANNOT read another org beneficiary (29-C)', async () => {
    await seedBeneficiary(ORG_A, 'ben-1');
    const ctx = authed(env, SUPER.uid, SUPER.claims);
    await assertFails(getDoc(doc(ctx.firestore(), 'beneficiaries', 'ben-1')));
  });

  it('anonymous user cannot read beneficiaries', async () => {
    await seedBeneficiary(ORG_A, 'ben-1');
    const ctx = env.unauthenticatedContext();
    await assertFails(getDoc(doc(ctx.firestore(), 'beneficiaries', 'ben-1')));
  });
});

describe('beneficiaries — write authorization', () => {
  it('admin can create beneficiary in own org', async () => {
    await seedBeneficiary(ORG_A, 'preexisting');
    const ctx = authed(env, ADMIN_A.uid, ADMIN_A.claims);
    await assertSucceeds(
      setDoc(doc(ctx.firestore(), 'beneficiaries', 'new-ben'), {
        orgId: ORG_A,
        name: 'new',
      }),
    );
  });

  it('admin cannot create beneficiary in foreign org', async () => {
    await seedBeneficiary(ORG_B, 'preexisting');
    const ctx = authed(env, ADMIN_A.uid, ADMIN_A.claims);
    await assertFails(
      setDoc(doc(ctx.firestore(), 'beneficiaries', 'cross-ben'), {
        orgId: ORG_B,
        name: 'attack',
      }),
    );
  });

  it('employee with write permission can update beneficiary', async () => {
    await seedBeneficiary(ORG_A, 'ben-1');
    const ctx = authed(env, EMP_A.uid, EMP_A.claims);
    await assertSucceeds(
      updateDoc(doc(ctx.firestore(), 'beneficiaries', 'ben-1'), { name: 'changed' }),
    );
  });

  it('employee without permission cannot update beneficiary', async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'beneficiaries', 'ben-1'), {
        orgId: ORG_A,
        name: 'seed',
      });
      await setDoc(doc(ctx.firestore(), 'organizations', ORG_A), {
        name: 'org A',
        employeeMenuPermissions: { beneficiaries: 'read' },
      });
    });
    const ctx = authed(env, EMP_A.uid, EMP_A.claims);
    await assertFails(
      updateDoc(doc(ctx.firestore(), 'beneficiaries', 'ben-1'), { name: 'changed' }),
    );
  });

  it('admin cannot delete beneficiary of foreign org', async () => {
    await seedBeneficiary(ORG_A, 'ben-1');
    const ctx = authed(env, ADMIN_B.uid, ADMIN_B.claims);
    await assertFails(deleteDoc(doc(ctx.firestore(), 'beneficiaries', 'ben-1')));
  });
});

/**
 * hourHistories 규칙은 `isOrgMember(resource.data.orgId)` 로 **문서 필드**를 본다.
 * list 평가에는 resource 가 없으므로, 등가 필터 없이 나열하면 규칙이 통째로 거부된다.
 * `deleteBeneficiary` ③단계가 바로 이 나열을 하므로, 필터가 빠지면 이용자 삭제가
 * 캐스케이드만 끝난 채 영구히 실패한다 — 회귀하면 여기서 잡힌다.
 */
describe('beneficiaries/{id}/hourHistories — list 가능 여부', () => {
  const seedHistory = async (orgId: string, benId: string) => {
    await seedBeneficiary(orgId, benId);
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(
        doc(ctx.firestore(), 'beneficiaries', benId, 'hourHistories', '2026-01'),
        { orgId, appliedYearMonth: '2026-01', allottedHours: 66 },
      );
    });
  };

  const historyCol = (ctx: ReturnType<typeof authed>, benId: string) =>
    collection(ctx.firestore(), 'beneficiaries', benId, 'hourHistories');

  it('admin은 개별 이력 문서를 읽을 수 있다 (get)', async () => {
    await seedHistory(ORG_A, 'ben-1');
    const ctx = authed(env, ADMIN_A.uid, ADMIN_A.claims);
    await assertSucceeds(
      getDoc(doc(ctx.firestore(), 'beneficiaries', 'ben-1', 'hourHistories', '2026-01')),
    );
  });

  it('admin은 orgId 등가 필터를 붙이면 이력을 나열할 수 있다 (deleteBeneficiary ③단계)', async () => {
    await seedHistory(ORG_A, 'ben-1');
    const ctx = authed(env, ADMIN_A.uid, ADMIN_A.claims);
    await assertSucceeds(
      getDocs(query(historyCol(ctx, 'ben-1'), where('orgId', '==', ORG_A))),
    );
  });

  it('이력이 없는 이용자도 필터를 붙인 나열은 성공한다', async () => {
    await seedBeneficiary(ORG_A, 'ben-empty');
    const ctx = authed(env, ADMIN_A.uid, ADMIN_A.claims);
    await assertSucceeds(
      getDocs(query(historyCol(ctx, 'ben-empty'), where('orgId', '==', ORG_A))),
    );
  });

  it('필터 없는 나열은 거부된다 — 규칙이 문서 필드에 의존하기 때문', async () => {
    await seedHistory(ORG_A, 'ben-1');
    const ctx = authed(env, ADMIN_A.uid, ADMIN_A.claims);
    await assertFails(getDocs(historyCol(ctx, 'ben-1')));
  });

  it('타 기관 admin은 필터를 붙여도 나열할 수 없다', async () => {
    await seedHistory(ORG_A, 'ben-1');
    const ctx = authed(env, ADMIN_B.uid, ADMIN_B.claims);
    await assertFails(
      getDocs(query(historyCol(ctx, 'ben-1'), where('orgId', '==', ORG_A))),
    );
  });
});
