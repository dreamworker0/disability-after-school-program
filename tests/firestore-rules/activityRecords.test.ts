import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';
import {
  assertFails,
  assertSucceeds,
  RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import { doc, setDoc, updateDoc, deleteDoc, deleteField, serverTimestamp } from 'firebase/firestore';
import { ADMIN_A, EMP_A, ORG_A, ORG_B, authed, createTestEnv } from './setup';

let env: RulesTestEnvironment;

const OTHER_EMP = { uid: 'other-emp', claims: { role: 'employee' as const, orgId: ORG_A } };

const seedOrg = async (orgId: string, perms: Record<string, 'read' | 'write'> = {}) => {
  await env.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), 'organizations', orgId), {
      name: `org ${orgId}`,
      employeeMenuPermissions: perms,
    });
  });
};

const seedRecord = async (
  id: string,
  orgId: string,
  createdBy: string,
  extra: Record<string, unknown> = {},
) => {
  await env.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), 'activityRecords', id), {
      orgId,
      createdBy,
      // 실제 기록은 addActivityRecord 가 항상 serverTimestamp 로 채운다. 이 값이 없으면 작성자
      // 수정 창이 닫힌다(fail-closed) — 그 경우는 아래 별도 테스트가 다룬다.
      createdAt: new Date(),
      content: 'seed',
      date: '2026-05-21',
      // 직원 홈이 만드는 기록의 상태. 작성자 수정 결과도 pending_review/absent 여야 하므로,
      // 상태 없는 레거시 기록은 아래 별도 테스트가 다룬다.
      status: 'pending_review',
      ...extra,
    });
  });
};

// status 필드가 아예 없는 레거시 기록(지운 ActivityRecordTab 이 만들던 모양). 14일 창 안.
const seedStatuslessRecord = async (id: string) => {
  await env.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), 'activityRecords', id), {
      orgId: ORG_A,
      createdBy: EMP_A.uid,
      createdAt: new Date(),
      content: 'legacy',
      date: '2026-05-21',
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

describe('activityRecords — ownership-based update', () => {
  it('any org member can create record in own org', async () => {
    await seedOrg(ORG_A);
    const ctx = authed(env, EMP_A.uid, EMP_A.claims);
    await assertSucceeds(
      setDoc(doc(ctx.firestore(), 'activityRecords', 'rec-1'), {
        orgId: ORG_A,
        createdBy: EMP_A.uid,
        createdAt: serverTimestamp(),
        status: 'pending_review',
        content: 'first',
      }),
    );
  });

  it('employee CANNOT create record in foreign org', async () => {
    await seedOrg(ORG_B);
    const ctx = authed(env, EMP_A.uid, EMP_A.claims);
    await assertFails(
      setDoc(doc(ctx.firestore(), 'activityRecords', 'rec-x'), {
        orgId: ORG_B,
        createdBy: EMP_A.uid,
      }),
    );
  });

  it('employee CANNOT create record with a forged createdBy (another user)', async () => {
    await seedOrg(ORG_A);
    const ctx = authed(env, EMP_A.uid, EMP_A.claims);
    await assertFails(
      setDoc(doc(ctx.firestore(), 'activityRecords', 'rec-forge'), {
        orgId: ORG_A,
        createdBy: OTHER_EMP.uid, // 타인 명의로 작성권/자가수정 창 위조 시도
        content: 'forged',
      }),
    );
  });

  it('record owner can update own record without explicit permission', async () => {
    await seedOrg(ORG_A);
    await seedRecord('rec-1', ORG_A, EMP_A.uid);
    const ctx = authed(env, EMP_A.uid, EMP_A.claims);
    await assertSucceeds(
      updateDoc(doc(ctx.firestore(), 'activityRecords', 'rec-1'), { content: 'edited' }),
    );
  });

  it('OTHER employee in same org cannot update someone else record without permission', async () => {
    await seedOrg(ORG_A, { activityRecords: 'read' });
    await seedRecord('rec-1', ORG_A, EMP_A.uid);
    const ctx = authed(env, OTHER_EMP.uid, OTHER_EMP.claims);
    await assertFails(
      updateDoc(doc(ctx.firestore(), 'activityRecords', 'rec-1'), { content: 'tamper' }),
    );
  });

  it('OTHER employee with write permission CAN update other record', async () => {
    await seedOrg(ORG_A, { activityRecords: 'write' });
    await seedRecord('rec-1', ORG_A, EMP_A.uid);
    const ctx = authed(env, OTHER_EMP.uid, OTHER_EMP.claims);
    await assertSucceeds(
      updateDoc(doc(ctx.firestore(), 'activityRecords', 'rec-1'), { content: 'edit' }),
    );
  });

  it('admin can always update any record in own org', async () => {
    await seedOrg(ORG_A);
    await seedRecord('rec-1', ORG_A, EMP_A.uid);
    const ctx = authed(env, ADMIN_A.uid, ADMIN_A.claims);
    await assertSucceeds(
      updateDoc(doc(ctx.firestore(), 'activityRecords', 'rec-1'), { content: 'admin-edit' }),
    );
  });

  it('only users with delete permission can delete records (not record owner alone)', async () => {
    await seedOrg(ORG_A, { activityRecords: 'read' });
    await seedRecord('rec-1', ORG_A, EMP_A.uid);
    const ctx = authed(env, EMP_A.uid, EMP_A.claims);
    await assertFails(deleteDoc(doc(ctx.firestore(), 'activityRecords', 'rec-1')));
  });
});

// 직원(메뉴 쓰기 권한 없음)이 관리자 검토를 건너뛰고 확정 실적을 만들거나, 14일 수정 창을
// 위조하지 못하는지. completed 는 관리자 확인(confirmActivityRecord)으로만 되는 값이다.
describe('activityRecords — 작성자 경로의 상태값·작성시각 제한', () => {
  const create = (actor: typeof EMP_A | typeof ADMIN_A, data: Record<string, unknown>) =>
    setDoc(doc(authed(env, actor.uid, actor.claims).firestore(), 'activityRecords', 'rec-new'), {
      orgId: ORG_A,
      createdBy: actor.uid,
      createdAt: serverTimestamp(),
      content: 'new',
      ...data,
    });

  it.each(['pending_review', 'absent'])('직원은 status=%s 로 만들 수 있다 (직원 홈 경로)', async (status) => {
    await seedOrg(ORG_A);
    await assertSucceeds(create(EMP_A, { status }));
  });

  // 방향 변경: status 를 비워 보내던 직원 화면 ActivityRecordTab 을 지웠다(#94). status 없는
  // 기록은 검토 대기열(status == 'pending_review')에 안 잡히면서 월별 합계에는 들어간다.
  it('직원은 status 없이 만들 수 없다 (검토 대기열 우회)', async () => {
    await seedOrg(ORG_A);
    await assertFails(create(EMP_A, {}));
  });

  it('직원은 status=null 로 만들 수 없다', async () => {
    await seedOrg(ORG_A);
    await assertFails(create(EMP_A, { status: null }));
  });

  it('activityRecords 쓰기를 위임받은 직원은 status 없이 만들 수 있다', async () => {
    await seedOrg(ORG_A, { activityRecords: 'write' });
    await assertSucceeds(create(EMP_A, {}));
  });

  it('직원이 completed 로 바로 만들 수 없다 (관리자 검토 우회)', async () => {
    await seedOrg(ORG_A);
    await assertFails(create(EMP_A, { status: 'completed' }));
  });

  it('직원이 hidden 으로 만들 수 없다', async () => {
    await seedOrg(ORG_A);
    await assertFails(create(EMP_A, { status: 'hidden' }));
  });

  it('직원이 createdAt 을 미래 시각으로 넣을 수 없다 (수정 창 영구화)', async () => {
    await seedOrg(ORG_A);
    await assertFails(create(EMP_A, { status: 'pending_review', createdAt: new Date('2099-01-01') }));
  });

  it('직원이 createdAt 을 빼고 만들 수 없다', async () => {
    await seedOrg(ORG_A);
    const ctx = authed(env, EMP_A.uid, EMP_A.claims);
    await assertFails(
      setDoc(doc(ctx.firestore(), 'activityRecords', 'rec-new'), {
        orgId: ORG_A,
        createdBy: EMP_A.uid,
        status: 'pending_review',
      }),
    );
  });

  it('관리자는 completed 로 만들 수 있다', async () => {
    await seedOrg(ORG_A);
    await assertSucceeds(create(ADMIN_A, { status: 'completed' }));
  });

  it('activityRecords 쓰기를 위임받은 직원은 completed 로 만들 수 있다', async () => {
    await seedOrg(ORG_A, { activityRecords: 'write' });
    await assertSucceeds(create(EMP_A, { status: 'completed' }));
  });

  it('읽기만 위임받은 직원은 completed 로 만들 수 없다', async () => {
    await seedOrg(ORG_A, { activityRecords: 'read' });
    await assertFails(create(EMP_A, { status: 'completed' }));
  });

  it('작성자가 자기 기록을 completed 로 올릴 수 없다', async () => {
    await seedOrg(ORG_A);
    await seedRecord('rec-1', ORG_A, EMP_A.uid, { status: 'pending_review' });
    const ctx = authed(env, EMP_A.uid, EMP_A.claims);
    await assertFails(
      updateDoc(doc(ctx.firestore(), 'activityRecords', 'rec-1'), { status: 'completed' }),
    );
  });

  it('관리자가 확인한(completed) 기록을 작성자가 completed 그대로 고칠 수 없다', async () => {
    await seedOrg(ORG_A);
    await seedRecord('rec-1', ORG_A, EMP_A.uid, { status: 'completed' });
    const ctx = authed(env, EMP_A.uid, EMP_A.claims);
    await assertFails(
      updateDoc(doc(ctx.firestore(), 'activityRecords', 'rec-1'), { content: 'tamper' }),
    );
  });

  it.each(['pending_review', 'absent'])(
    '확인된 기록을 작성자가 고치며 %s 로 되돌리는 것은 허용 (재검토)',
    async (status) => {
      await seedOrg(ORG_A);
      await seedRecord('rec-1', ORG_A, EMP_A.uid, { status: 'completed' });
      const ctx = authed(env, EMP_A.uid, EMP_A.claims);
      await assertSucceeds(
        updateDoc(doc(ctx.firestore(), 'activityRecords', 'rec-1'), { content: 'fix', status }),
      );
    },
  );

  it('작성자가 검토 대기 기록의 status 를 지울 수 없다 (검토 대기열 이탈)', async () => {
    await seedOrg(ORG_A);
    await seedRecord('rec-1', ORG_A, EMP_A.uid, { status: 'pending_review' });
    const ctx = authed(env, EMP_A.uid, EMP_A.claims);
    await assertFails(
      updateDoc(doc(ctx.firestore(), 'activityRecords', 'rec-1'), { status: deleteField() }),
    );
  });

  it('status 없는 레거시 기록을 작성자가 상태 없이 그대로 고칠 수 없다', async () => {
    await seedOrg(ORG_A);
    await seedStatuslessRecord('rec-1');
    const ctx = authed(env, EMP_A.uid, EMP_A.claims);
    await assertFails(
      updateDoc(doc(ctx.firestore(), 'activityRecords', 'rec-1'), { content: 'edit' }),
    );
  });

  it.each(['pending_review', 'absent'])(
    'status 없는 레거시 기록도 작성자가 %s 를 함께 보내면 고칠 수 있다 (직원 홈 편집)',
    async (status) => {
      await seedOrg(ORG_A);
      await seedStatuslessRecord('rec-1');
      const ctx = authed(env, EMP_A.uid, EMP_A.claims);
      await assertSucceeds(
        updateDoc(doc(ctx.firestore(), 'activityRecords', 'rec-1'), { content: 'edit', status }),
      );
    },
  );

  // 방향 변경: 예전 규칙은 get('createdAt', request.time) 폴백 때문에 createdAt 이 없는 기록을
  // 작성자가 기한 없이 고칠 수 있었다(기존 'record owner can update own record' 테스트가 createdAt
  // 없는 시드로 이 동작을 허용으로 고정하고 있었다).
  it('createdAt 이 없는 기록은 작성자 수정 창이 열리지 않는다 (fail-closed)', async () => {
    await seedOrg(ORG_A);
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'activityRecords', 'rec-legacy'), {
        orgId: ORG_A,
        createdBy: EMP_A.uid,
        status: 'pending_review',
        content: 'legacy',
      });
    });
    const ctx = authed(env, EMP_A.uid, EMP_A.claims);
    await assertFails(
      updateDoc(doc(ctx.firestore(), 'activityRecords', 'rec-legacy'), { content: 'edit' }),
    );
  });

  it('createdAt 이 타임스탬프가 아니면(문자열) 작성자 수정 창이 열리지 않는다', async () => {
    await seedOrg(ORG_A);
    await seedRecord('rec-1', ORG_A, EMP_A.uid, { createdAt: '2099-01-01T00:00:00Z' });
    const ctx = authed(env, EMP_A.uid, EMP_A.claims);
    await assertFails(
      updateDoc(doc(ctx.firestore(), 'activityRecords', 'rec-1'), { content: 'edit' }),
    );
  });

  it('14일이 지난 기록은 작성자가 고칠 수 없다', async () => {
    await seedOrg(ORG_A);
    await seedRecord('rec-1', ORG_A, EMP_A.uid, {
      createdAt: new Date(Date.now() - 15 * 24 * 60 * 60 * 1000),
    });
    const ctx = authed(env, EMP_A.uid, EMP_A.claims);
    await assertFails(
      updateDoc(doc(ctx.firestore(), 'activityRecords', 'rec-1'), { content: 'late' }),
    );
  });

  it('관리자는 createdAt 이 없는 기록도 고칠 수 있다', async () => {
    await seedOrg(ORG_A);
    await env.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'activityRecords', 'rec-legacy'), {
        orgId: ORG_A,
        createdBy: EMP_A.uid,
        content: 'legacy',
      });
    });
    const ctx = authed(env, ADMIN_A.uid, ADMIN_A.claims);
    await assertSucceeds(
      updateDoc(doc(ctx.firestore(), 'activityRecords', 'rec-legacy'), { content: 'admin-edit' }),
    );
  });

  it('관리자는 확인(confirm) — pending_review → completed 가 가능하다', async () => {
    await seedOrg(ORG_A);
    await seedRecord('rec-1', ORG_A, EMP_A.uid, { status: 'pending_review' });
    const ctx = authed(env, ADMIN_A.uid, ADMIN_A.claims);
    await assertSucceeds(
      updateDoc(doc(ctx.firestore(), 'activityRecords', 'rec-1'), { status: 'completed' }),
    );
  });
});
