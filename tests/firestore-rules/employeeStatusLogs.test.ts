import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';
import {
  assertFails,
  assertSucceeds,
  RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import { addDoc, collection, deleteDoc, doc, getDoc, getDocs, setDoc, updateDoc } from 'firebase/firestore';
import { ADMIN_A, ADMIN_B, EMP_A, ORG_A, SUPER, authed, createTestEnv } from './setup';

let env: RulesTestEnvironment;

const LOG_PATH = ['organizations', ORG_A, 'employeeStatusLogs'] as const;

// 직원 재직 상태 로그 한 건 — 실제 addEmployeeStatusLog 가 남기는 모양(동료 이메일·사유 포함).
const seedLog = async () => {
  await env.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), 'organizations', ORG_A), { name: 'org A', status: 'approved' });
    await setDoc(doc(ctx.firestore(), ...LOG_PATH, 'log-1'), {
      employeeId: 'emp-other',
      employeeName: '동료',
      employeeEmail: 'colleague@example.com',
      previousStatus: 'active',
      newStatus: 'resigned',
      changedByUid: ADMIN_A.uid,
      changedByName: '관리자',
      changedByEmail: 'admin@example.com',
      reason: '개인 사정',
      timestamp: new Date(),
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
 * 직원 상태 로그는 동료의 이메일과 퇴사·휴직 사유를 담는다. 예전 규칙은 기관 멤버 전원에게
 * 읽기를 열어, 직원이 users 문서에서 막힌 동료 연락처를 이 로그로 우회해 읽을 수 있었다(감사 #19).
 */
describe('employeeStatusLogs — 읽기는 관리자만', () => {
  it('같은 기관 admin 은 로그를 읽을 수 있다', async () => {
    await seedLog();
    const db = authed(env, ADMIN_A.uid, ADMIN_A.claims).firestore();
    await assertSucceeds(getDoc(doc(db, ...LOG_PATH, 'log-1')));
    await assertSucceeds(getDocs(collection(db, ...LOG_PATH)));
  });

  it('superAdmin 은 로그를 읽을 수 있다', async () => {
    await seedLog();
    const db = authed(env, SUPER.uid, SUPER.claims).firestore();
    await assertSucceeds(getDoc(doc(db, ...LOG_PATH, 'log-1')));
  });

  it('같은 기관 employee 는 로그 한 건을 읽을 수 없다', async () => {
    await seedLog();
    const db = authed(env, EMP_A.uid, EMP_A.claims).firestore();
    await assertFails(getDoc(doc(db, ...LOG_PATH, 'log-1')));
  });

  it('같은 기관 employee 는 로그 목록을 조회할 수 없다', async () => {
    await seedLog();
    const db = authed(env, EMP_A.uid, EMP_A.claims).firestore();
    await assertFails(getDocs(collection(db, ...LOG_PATH)));
  });

  it('다른 기관 admin 은 로그를 읽을 수 없다', async () => {
    await seedLog();
    const db = authed(env, ADMIN_B.uid, ADMIN_B.claims).firestore();
    await assertFails(getDoc(doc(db, ...LOG_PATH, 'log-1')));
  });
});

// 감사 로그는 남긴 뒤 고치거나 지울 수 없고, 행위자(changedByUid)는 남기는 사람 본인이어야 한다.
describe('employeeStatusLogs — 생성만, 행위자 고정', () => {
  const newLog = { employeeId: 'emp-x', previousStatus: 'active', newStatus: 'on_leave', reason: '휴직' };

  it('admin 은 본인을 행위자로 로그를 남길 수 있다 (직원 관리 화면)', async () => {
    await seedLog();
    const db = authed(env, ADMIN_A.uid, ADMIN_A.claims).firestore();
    await assertSucceeds(addDoc(collection(db, ...LOG_PATH), { ...newLog, changedByUid: ADMIN_A.uid }));
  });

  it('admin 이 남의 이름(changedByUid)으로 로그를 남길 수 없다', async () => {
    await seedLog();
    const db = authed(env, ADMIN_A.uid, ADMIN_A.claims).firestore();
    await assertFails(addDoc(collection(db, ...LOG_PATH), { ...newLog, changedByUid: 'another-admin' }));
  });

  it('admin 이 행위자 없이 로그를 남길 수 없다', async () => {
    await seedLog();
    const db = authed(env, ADMIN_A.uid, ADMIN_A.claims).firestore();
    await assertFails(addDoc(collection(db, ...LOG_PATH), newLog));
  });

  it('admin 도 남긴 로그를 고칠 수 없다', async () => {
    await seedLog();
    const db = authed(env, ADMIN_A.uid, ADMIN_A.claims).firestore();
    await assertFails(updateDoc(doc(db, ...LOG_PATH, 'log-1'), { reason: '수정' }));
  });

  it('admin 도 남긴 로그를 지울 수 없다', async () => {
    await seedLog();
    const db = authed(env, ADMIN_A.uid, ADMIN_A.claims).firestore();
    await assertFails(deleteDoc(doc(db, ...LOG_PATH, 'log-1')));
  });

  it('employee 는 로그를 남길 수 없다', async () => {
    await seedLog();
    const db = authed(env, EMP_A.uid, EMP_A.claims).firestore();
    await assertFails(addDoc(collection(db, ...LOG_PATH), { ...newLog, changedByUid: EMP_A.uid }));
  });
});
