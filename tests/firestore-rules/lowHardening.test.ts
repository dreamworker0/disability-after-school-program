/**
 * 보안 감사 Low 항목 — 규칙 쪽 하드닝 회귀 방지.
 *
 *  - hourHistories 쓰기가 부모 이용자 문서의 orgId 에 묶이는가 (타 기관 경로에 위조 이력 주입 차단)
 *  - preRegistered(동료 이름·이메일) 읽기가 admin 한정인가
 *  - orgApplications 생성이 닫혀 있고, 이메일 대조 읽기가 인증된 이메일에서만 되는가
 *  - feedbacks 본문 길이·첨부 개수 상한 (생성 트리거가 Gemini·Discord 로 보내는 입력)
 *  - programChangeLogs 행위자(changedByUid) 고정, favorites 수정 결과 소유자, 관리자 본인 역할 변경 금지
 *
 * (주간활동 앱 tests/firestore-rules/lowHardening.test.ts 에서 이식 — orgApplications 생성·feedbacks 상한,
 *  관리자 본인 역할 케이스 추가)
 */
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';
import {
  assertFails,
  assertSucceeds,
  RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import { addDoc, deleteDoc, doc, getDoc, getDocs, collection, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { ADMIN_A, ADMIN_B, EMP_A, ORG_A, ORG_B, authed, createTestEnv } from './setup';

let env: RulesTestEnvironment;

beforeAll(async () => {
  env = await createTestEnv();
});

afterAll(async () => {
  await env?.cleanup();
});

beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    for (const orgId of [ORG_A, ORG_B]) {
      await setDoc(doc(ctx.firestore(), 'organizations', orgId), { name: orgId, status: 'approved' });
    }
    await setDoc(doc(ctx.firestore(), 'beneficiaries', 'ben-b'), { orgId: ORG_B, name: 'B 이용자' });
    await setDoc(doc(ctx.firestore(), 'beneficiaries', 'ben-a'), { orgId: ORG_A, name: 'A 이용자' });
  });
});

const seed = (path: string, data: Record<string, unknown>) =>
  env.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), path), data);
  });

describe('hourHistories — 부모 이용자 orgId 에 묶임', () => {
  const history = { appliedYearMonth: '2026-10', allottedHours: 100 };

  it('자기 기관 이용자 아래에는 이력을 만들 수 있다', async () => {
    const ctx = authed(env, ADMIN_A.uid, ADMIN_A.claims);
    await assertSucceeds(
      setDoc(doc(ctx.firestore(), 'beneficiaries/ben-a/hourHistories/2026-10'), { ...history, orgId: ORG_A }),
    );
  });

  it('타 기관 이용자 경로 아래에 자기 orgId 로 이력을 만들 수 없다', async () => {
    const ctx = authed(env, ADMIN_A.uid, ADMIN_A.claims);
    await assertFails(
      setDoc(doc(ctx.firestore(), 'beneficiaries/ben-b/hourHistories/2026-10'), { ...history, orgId: ORG_A }),
    );
  });

  it('부모가 없는 경로에는 만들 수 없다', async () => {
    const ctx = authed(env, ADMIN_A.uid, ADMIN_A.claims);
    await assertFails(
      setDoc(doc(ctx.firestore(), 'beneficiaries/no-such/hourHistories/2026-10'), { ...history, orgId: ORG_A }),
    );
  });

  it('이미 주입된 위조 이력(문서 orgId≠부모 orgId)은 주입한 쪽도 고치거나 지울 수 없다', async () => {
    await seed('beneficiaries/ben-b/hourHistories/2026-09', { ...history, orgId: ORG_A });
    const ctx = authed(env, ADMIN_A.uid, ADMIN_A.claims);
    const ref = doc(ctx.firestore(), 'beneficiaries/ben-b/hourHistories/2026-09');
    await assertFails(updateDoc(ref, { allottedHours: 1 }));
    await assertFails(deleteDoc(ref));
  });

  it('정상 이력은 같은 기관 admin 이 고치고 지울 수 있다', async () => {
    await seed('beneficiaries/ben-b/hourHistories/2026-09', { ...history, orgId: ORG_B });
    const ctx = authed(env, ADMIN_B.uid, ADMIN_B.claims);
    const ref = doc(ctx.firestore(), 'beneficiaries/ben-b/hourHistories/2026-09');
    await assertSucceeds(updateDoc(ref, { allottedHours: 120 }));
    await assertSucceeds(deleteDoc(ref));
  });

  it('부모가 이미 지워진 고아 이력은 지울 수 있다', async () => {
    await seed('beneficiaries/gone/hourHistories/2026-09', { ...history, orgId: ORG_A });
    const ctx = authed(env, ADMIN_A.uid, ADMIN_A.claims);
    await assertSucceeds(deleteDoc(doc(ctx.firestore(), 'beneficiaries/gone/hourHistories/2026-09')));
  });
});

describe('preRegistered — admin 만 읽는다', () => {
  beforeEach(async () => {
    await seed(`organizations/${ORG_A}/preRegistered/p1`, { name: '김사전', email: 'pre@example.com' });
  });

  it('같은 기관 admin 은 읽을 수 있다', async () => {
    const ctx = authed(env, ADMIN_A.uid, ADMIN_A.claims);
    await assertSucceeds(getDocs(collection(ctx.firestore(), `organizations/${ORG_A}/preRegistered`)));
  });

  it('같은 기관 employee 는 읽을 수 없다 (동료 이름·이메일)', async () => {
    const ctx = authed(env, EMP_A.uid, EMP_A.claims);
    await assertFails(getDocs(collection(ctx.firestore(), `organizations/${ORG_A}/preRegistered`)));
    await assertFails(getDoc(doc(ctx.firestore(), `organizations/${ORG_A}/preRegistered/p1`)));
  });
});

describe('orgApplications — 인증된 이메일만 대조', () => {
  beforeEach(async () => {
    await seed('orgApplications/a1', { applicantEmail: 'owner@example.com', applicantPhone: '010-0000-0000' });
  });

  it('인증된 같은 이메일은 읽을 수 있다', async () => {
    const ctx = env.authenticatedContext('u1', { email: 'owner@example.com', email_verified: true });
    await assertSucceeds(getDoc(doc(ctx.firestore(), 'orgApplications/a1')));
  });

  it('미인증 이메일은 같아도 읽을 수 없다', async () => {
    const ctx = env.authenticatedContext('u2', { email: 'owner@example.com', email_verified: false });
    await assertFails(getDoc(doc(ctx.firestore(), 'orgApplications/a1')));
  });

  it('로그인 사용자도 orgApplications 문서를 만들 수 없다 (쓰기 경로 없는 레거시)', async () => {
    const ctx = env.authenticatedContext('u3', { email: 'x@example.com', email_verified: true });
    await assertFails(setDoc(doc(ctx.firestore(), 'orgApplications/new'), { applicantEmail: 'x@example.com' }));
  });
});

describe('feedbacks — 본문·첨부 상한 (Gemini·Discord 입력)', () => {
  const base = (uid: string) => ({
    message: '문의드립니다',
    imageUrls: [],
    userEmail: 'e@x.com',
    userName: '직원',
    organizationId: ORG_A,
    authorUid: uid,
    status: 'unread',
    createdAt: serverTimestamp(),
  });

  it('정상 피드백은 작성할 수 있다 (FeedbackForm 형태)', async () => {
    const ctx = authed(env, EMP_A.uid, EMP_A.claims);
    await assertSucceeds(addDoc(collection(ctx.firestore(), 'feedbacks'), base(EMP_A.uid)));
  });

  it('2000자를 넘는 본문은 거부한다', async () => {
    const ctx = authed(env, EMP_A.uid, EMP_A.claims);
    await assertFails(addDoc(collection(ctx.firestore(), 'feedbacks'), { ...base(EMP_A.uid), message: '가'.repeat(2001) }));
  });

  it('문자열이 아닌 본문은 거부한다', async () => {
    const ctx = authed(env, EMP_A.uid, EMP_A.claims);
    await assertFails(addDoc(collection(ctx.firestore(), 'feedbacks'), { ...base(EMP_A.uid), message: { a: 1 } }));
  });

  it('첨부가 5개를 넘거나 목록이 아니면 거부한다', async () => {
    const ctx = authed(env, EMP_A.uid, EMP_A.claims);
    await assertFails(addDoc(collection(ctx.firestore(), 'feedbacks'), { ...base(EMP_A.uid), imageUrls: ['1', '2', '3', '4', '5', '6'] }));
    await assertFails(addDoc(collection(ctx.firestore(), 'feedbacks'), { ...base(EMP_A.uid), imageUrls: 'x' }));
  });
});

// 공통 프로그램 변경 이력: 불변은 이미 맞았고, 행위자(changedByUid)가 남기는 사람 본인이어야 한다.
describe('programChangeLogs — 행위자 고정', () => {
  const log = (changedByUid: string) => ({
    date: '2026-10-18',
    yearMonth: '2026-10',
    group: '1반',
    timeSlots: ['오후'],
    newProgram: '미술',
    reason: '강사 사정',
    affectedCount: 3,
    changedByUid,
    changedByName: '관리자',
    timestamp: serverTimestamp(),
  });

  it('admin 은 본인을 행위자로 이력을 남길 수 있다', async () => {
    const ctx = authed(env, ADMIN_A.uid, ADMIN_A.claims);
    await assertSucceeds(addDoc(collection(ctx.firestore(), `organizations/${ORG_A}/programChangeLogs`), log(ADMIN_A.uid)));
  });

  it('admin 이 남의 이름으로 이력을 남길 수 없다', async () => {
    const ctx = authed(env, ADMIN_A.uid, ADMIN_A.claims);
    await assertFails(addDoc(collection(ctx.firestore(), `organizations/${ORG_A}/programChangeLogs`), log(EMP_A.uid)));
  });

  it('activityRecords 쓰기를 위임받은 직원도 남의 이름으로는 남길 수 없다', async () => {
    await seed(`organizations/${ORG_A}`, { name: ORG_A, status: 'approved', employeeMenuPermissions: { activityRecords: 'write' } });
    const ctx = authed(env, EMP_A.uid, EMP_A.claims);
    await assertSucceeds(addDoc(collection(ctx.firestore(), `organizations/${ORG_A}/programChangeLogs`), log(EMP_A.uid)));
    await assertFails(addDoc(collection(ctx.firestore(), `organizations/${ORG_A}/programChangeLogs`), log(ADMIN_A.uid)));
  });
});

describe('favorites — 수정 결과도 본인 소유', () => {
  it('본인 즐겨찾기는 고칠 수 있다', async () => {
    await seed('favorites/fav-1', { userId: EMP_A.uid, label: 'x' });
    const ctx = authed(env, EMP_A.uid, EMP_A.claims);
    await assertSucceeds(updateDoc(doc(ctx.firestore(), 'favorites/fav-1'), { label: 'y' }));
  });

  it('본인 즐겨찾기를 남의 소유로 바꿀 수 없다', async () => {
    await seed('favorites/fav-1', { userId: EMP_A.uid, label: 'x' });
    const ctx = authed(env, EMP_A.uid, EMP_A.claims);
    await assertFails(updateDoc(doc(ctx.firestore(), 'favorites/fav-1'), { userId: ADMIN_A.uid }));
  });
});

// 마지막 관리자 보호는 화면에만 있었다. 남을 강등하면 강등하는 admin 이 남으므로, 본인 역할 변경만
// 막으면 기관 admin 이 0명이 되는 경로(규칙상)가 닫힌다.
describe('users — 관리자 본인 역할 변경 금지', () => {
  const ADMIN_A2 = { uid: 'admin-A2', claims: { role: 'admin' as const, orgId: ORG_A } };

  beforeEach(async () => {
    for (const u of [ADMIN_A, ADMIN_A2]) {
      await seed(`users/${u.uid}`, { email: `${u.uid}@x.com`, name: u.uid, role: 'admin', organizationId: ORG_A, status: 'active' });
    }
  });

  it('admin 은 자기 역할을 employee 로 바꿀 수 없다', async () => {
    const ctx = authed(env, ADMIN_A.uid, ADMIN_A.claims);
    await assertFails(updateDoc(doc(ctx.firestore(), `users/${ADMIN_A.uid}`), { role: 'employee' }));
  });

  it('admin 은 다른 admin 을 employee 로 바꿀 수 있다 (화면이 마지막 관리자 여부를 본다)', async () => {
    const ctx = authed(env, ADMIN_A.uid, ADMIN_A.claims);
    await assertSucceeds(updateDoc(doc(ctx.firestore(), `users/${ADMIN_A2.uid}`), { role: 'employee' }));
  });

  it('admin 은 자기 이름 등 프로필은 고칠 수 있다 (같은 역할 값을 함께 보내도 허용)', async () => {
    const ctx = authed(env, ADMIN_A.uid, ADMIN_A.claims);
    await assertSucceeds(
      updateDoc(doc(ctx.firestore(), `users/${ADMIN_A.uid}`), {
        name: '새이름', role: 'admin', status: 'active', onLeaveAt: null, resignedAt: null,
      }),
    );
  });
});
