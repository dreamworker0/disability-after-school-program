// refactor-smoke.spec.ts 전용 시드 정리 — 별도 tsx 프로세스로 실행한다.
import {
    E2E_PROJECT_ID,
    AUTH_EMULATOR_HOST,
    FIRESTORE_EMULATOR_HOST,
} from './constants';

async function main() {
    process.env.FIREBASE_AUTH_EMULATOR_HOST = AUTH_EMULATOR_HOST;
    process.env.FIRESTORE_EMULATOR_HOST = FIRESTORE_EMULATOR_HOST;
    const { initializeApp, getApps } = await import('firebase-admin/app');
    const { getAuth } = await import('firebase-admin/auth');
    const { getFirestore } = await import('firebase-admin/firestore');
    const app = getApps()[0] ?? initializeApp({ projectId: E2E_PROJECT_ID });
    const auth = getAuth(app);
    const db = getFirestore(app);

    await auth.deleteUser('e2e-smoke-superadmin').catch(() => {});
    await db.doc('users/e2e-smoke-superadmin').delete();
    await db.doc('beneficiaries/e2e-smoke-ben').delete();
    await db.doc('activityRecords/e2e-smoke-rec-1').delete();
    await db.doc('activityRecords/e2e-smoke-rec-2').delete();
}

main().then(() => process.exit(0)).catch((err) => { console.error('[refactor-smoke.teardown] 실패:', err); process.exit(1); });
