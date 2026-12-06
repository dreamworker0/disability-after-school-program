import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';
import {
  assertFails,
  assertSucceeds,
  RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc, updateDoc } from 'firebase/firestore';
import {
  ADMIN_A,
  EMP_A,
  ORG_A,
  ORG_B,
  authed,
  createTestEnv,
} from './setup';

// org 격리 필드(orgId/organizationId)를 update 로 타 기관 값으로 바꿔
// 그 기관의 쿼리 결과에 데이터를 주입하는 공격(테넌트 간 데이터 주입)을 차단하는지 검증.
let env: RulesTestEnvironment;

const seedOrg = async (orgId: string) => {
  await env.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), 'organizations', orgId), {
      name: `org ${orgId}`,
      status: 'active',
      // activityRecords 메뉴 write 를 주지 않아야 직원의 활동기록 수정이
      // canWriteMenu 경로가 아닌 '작성자 자가수정' 분기로만 평가된다.
      employeeMenuPermissions: { beneficiaries: 'write' },
    });
  });
};

const seedDoc = async (col: string, id: string, data: Record<string, unknown>) => {
  await env.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), col, id), data);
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
  await seedOrg(ORG_A);
  await seedOrg(ORG_B);
});

describe('org 격리 필드 불변 — orgId 컬렉션', () => {
  const cases: Array<{ col: string; extra?: Record<string, unknown> }> = [
    { col: 'beneficiaries', extra: { name: 'seed' } },
    { col: 'programs' },
    { col: 'activityPlans' },
    { col: 'voucherPayments' },
    // 'groups' 는 쓰기 자체가 차단되어 이 검사 대상이 아니다 (아래 별도 describe)
    { col: 'beneficiaryMonthlyActivities' },
    { col: 'substituteStaff' },
  ];

  for (const { col, extra } of cases) {
    it(`${col}: 같은 기관 admin 도 orgId 를 타 기관으로 변경할 수 없다`, async () => {
      await seedDoc(col, 'doc-1', { orgId: ORG_A, ...extra });
      const ctx = authed(env, ADMIN_A.uid, ADMIN_A.claims);
      await assertFails(
        updateDoc(doc(ctx.firestore(), col, 'doc-1'), { orgId: ORG_B }),
      );
    });

    it(`${col}: orgId 를 건드리지 않는 일반 수정은 허용된다`, async () => {
      await seedDoc(col, 'doc-1', { orgId: ORG_A, ...extra });
      const ctx = authed(env, ADMIN_A.uid, ADMIN_A.claims);
      await assertSucceeds(
        updateDoc(doc(ctx.firestore(), col, 'doc-1'), { memo: 'updated' }),
      );
    });
  }
});

describe('groups — 레거시 컬렉션 쓰기 차단', () => {
  it('같은 기관 admin 도 쓸 수 없다 (읽기만 허용)', async () => {
    await seedDoc('groups', 'g-1', { orgId: ORG_A });
    const ctx = authed(env, ADMIN_A.uid, ADMIN_A.claims);
    await assertFails(
      updateDoc(doc(ctx.firestore(), 'groups', 'g-1'), { memo: 'updated' }),
    );
  });

  it('남은 레거시 문서 읽기는 허용된다', async () => {
    await seedDoc('groups', 'g-1', { orgId: ORG_A });
    const ctx = authed(env, ADMIN_A.uid, ADMIN_A.claims);
    await assertSucceeds(getDoc(doc(ctx.firestore(), 'groups', 'g-1')));
  });
});

describe('org 격리 필드 불변 — organizationId 컬렉션', () => {
  it('classMatchings: organizationId 변경은 거부된다', async () => {
    await seedDoc('classMatchings', 'cm-1', { organizationId: ORG_A });
    const ctx = authed(env, ADMIN_A.uid, ADMIN_A.claims);
    await assertFails(
      updateDoc(doc(ctx.firestore(), 'classMatchings', 'cm-1'), { organizationId: ORG_B }),
    );
  });

  it('classMatchings: organizationId 외 필드 수정은 허용된다', async () => {
    await seedDoc('classMatchings', 'cm-1', { organizationId: ORG_A });
    const ctx = authed(env, ADMIN_A.uid, ADMIN_A.claims);
    await assertSucceeds(
      updateDoc(doc(ctx.firestore(), 'classMatchings', 'cm-1'), { memo: 'ok' }),
    );
  });
});

describe('activityRecords — 작성자 자가수정 창 위변조 차단', () => {
  const seedRecord = (createdAt: Date) =>
    seedDoc('activityRecords', 'rec-1', {
      orgId: ORG_A,
      createdBy: EMP_A.uid,
      createdAt,
      // 작성자 수정 결과는 pending_review/absent 여야 한다 (activityRecords.test.ts 참고)
      status: 'pending_review',
      content: 'seed',
    });

  it('작성자는 14일 내 내용 수정이 가능하다', async () => {
    await seedRecord(new Date());
    const ctx = authed(env, EMP_A.uid, EMP_A.claims);
    await assertSucceeds(
      updateDoc(doc(ctx.firestore(), 'activityRecords', 'rec-1'), { content: 'edited' }),
    );
  });

  it('작성자가 createdAt 을 갱신해 수정 창을 연장할 수 없다', async () => {
    await seedRecord(new Date());
    const ctx = authed(env, EMP_A.uid, EMP_A.claims);
    await assertFails(
      updateDoc(doc(ctx.firestore(), 'activityRecords', 'rec-1'), {
        content: 'edited',
        createdAt: new Date(),
      }),
    );
  });

  it('작성자가 createdBy 를 변경할 수 없다', async () => {
    await seedRecord(new Date());
    const ctx = authed(env, EMP_A.uid, EMP_A.claims);
    await assertFails(
      updateDoc(doc(ctx.firestore(), 'activityRecords', 'rec-1'), { createdBy: 'someone-else' }),
    );
  });

  it('작성자가 orgId 를 타 기관으로 변경할 수 없다', async () => {
    await seedRecord(new Date());
    const ctx = authed(env, EMP_A.uid, EMP_A.claims);
    await assertFails(
      updateDoc(doc(ctx.firestore(), 'activityRecords', 'rec-1'), { orgId: ORG_B }),
    );
  });
});
