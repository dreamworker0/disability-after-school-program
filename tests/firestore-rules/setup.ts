import {
  initializeTestEnvironment,
  RulesTestEnvironment,
  RulesTestContext,
} from '@firebase/rules-unit-testing';
import { readFileSync } from 'fs';
import { resolve } from 'path';

export const PROJECT_ID = 'rules-test-' + Math.random().toString(36).slice(2, 8);

export async function createTestEnv(): Promise<RulesTestEnvironment> {
  return await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: {
      rules: readFileSync(resolve(__dirname, '../../firestore.rules'), 'utf8'),
      host: '127.0.0.1',
      port: 8080,
    },
  });
}

/**
 * Storage rules 용 환경. Firestore 전용 테스트가 Storage 에뮬레이터에 묶이지 않도록 따로 둔다.
 * test:rules:ci 가 `--only firestore,storage` 로 두 에뮬레이터를 함께 띄운다(포트는 firebase.json).
 */
export async function createStorageTestEnv(): Promise<RulesTestEnvironment> {
  return await initializeTestEnvironment({
    projectId: PROJECT_ID,
    storage: {
      rules: readFileSync(resolve(__dirname, '../../storage.rules'), 'utf8'),
      host: '127.0.0.1',
      port: 9199,
    },
  });
}

type Claims = {
  role?: 'superAdmin' | 'admin' | 'employee';
  orgId?: string | null;
};

export function authed(
  env: RulesTestEnvironment,
  uid: string,
  claims: Claims = {},
): RulesTestContext {
  return env.authenticatedContext(uid, {
    role: claims.role,
    orgId: claims.orgId ?? null,
  } as Record<string, unknown>);
}

export function anon(env: RulesTestEnvironment): RulesTestContext {
  return env.unauthenticatedContext();
}

export const ORG_A = 'org-A';
export const ORG_B = 'org-B';

export const ADMIN_A = { uid: 'admin-A', claims: { role: 'admin' as const, orgId: ORG_A } };
export const EMP_A = { uid: 'emp-A', claims: { role: 'employee' as const, orgId: ORG_A } };
export const ADMIN_B = { uid: 'admin-B', claims: { role: 'admin' as const, orgId: ORG_B } };
export const EMP_B = { uid: 'emp-B', claims: { role: 'employee' as const, orgId: ORG_B } };
export const SUPER = { uid: 'super-1', claims: { role: 'superAdmin' as const } };
