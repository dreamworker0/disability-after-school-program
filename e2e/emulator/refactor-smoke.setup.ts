// refactor-smoke.spec.ts 전용 시드 — 별도 tsx 프로세스로 실행한다.
// (playwright 로더에서 firebase-admin import 시 gaxios→uuid(ESM override) 링킹이 깨지므로 분리)
//
// 공유 시드(홍길동/김이음)와 격리하기 위해 전용 superAdmin 계정·이용자·활동기록만 만든다.
import {
    ORG_ID,
    E2E_PROJECT_ID,
    AUTH_EMULATOR_HOST,
    FIRESTORE_EMULATOR_HOST,
} from './constants';

export const SMOKE_SUPERADMIN = {
    uid: 'e2e-smoke-superadmin',
    email: 'superadmin@e2e.test',
    password: 'e2e-Super!234',
    name: '최운영',
};
export const SMOKE_BEN = { id: 'e2e-smoke-ben', name: '스모크갑' };
export const SMOKE_RECORD_IDS = ['e2e-smoke-rec-1', 'e2e-smoke-rec-2'];

async function main() {
    process.env.FIREBASE_AUTH_EMULATOR_HOST = AUTH_EMULATOR_HOST;
    process.env.FIRESTORE_EMULATOR_HOST = FIRESTORE_EMULATOR_HOST;
    const { initializeApp, getApps } = await import('firebase-admin/app');
    const { getAuth } = await import('firebase-admin/auth');
    const { getFirestore, Timestamp } = await import('firebase-admin/firestore');
    const app = getApps()[0] ?? initializeApp({ projectId: E2E_PROJECT_ID });
    const auth = getAuth(app);
    const db = getFirestore(app);

    const createdAt = Timestamp.fromDate(new Date('2026-01-01T00:00:00+09:00'));
    const now = new Date();
    const yearMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;

    // 1. superAdmin 계정 (서비스 운영 대시보드 진입용)
    // beforeAll이 playwright 워커마다 실행되므로 멱등해야 한다 — 이미 있으면 통과.
    try {
        await auth.createUser({
            uid: SMOKE_SUPERADMIN.uid,
            email: SMOKE_SUPERADMIN.email,
            password: SMOKE_SUPERADMIN.password,
            displayName: SMOKE_SUPERADMIN.name,
            emailVerified: true,
        });
    } catch (err) {
        if ((err as { code?: string }).code !== 'auth/uid-already-exists') throw err;
    }
    await auth.setCustomUserClaims(SMOKE_SUPERADMIN.uid, { role: 'superAdmin' });
    await db.doc(`users/${SMOKE_SUPERADMIN.uid}`).set({
        name: SMOKE_SUPERADMIN.name,
        email: SMOKE_SUPERADMIN.email,
        role: 'superAdmin',
        status: 'active',
        createdAt,
    });

    // 2. 통계분석(활동시간) 검증용 전용 이용자 + 당월 활동기록 2건(각 2시간 → 합 4h)
    //    반편성에 넣지 않아 달력/월간보고서 화면(activeClients)에는 나타나지 않는다.
    await db.doc(`beneficiaries/${SMOKE_BEN.id}`).set({
        orgId: ORG_ID,
        name: SMOKE_BEN.name,
        birthDate: '1995-03-01',
        gender: '남',
        allottedHours: 132,
        disabilityType: '지적장애',
        group: '',
        isActive: true,
        assignedStaffUids: [],
        history: [],
        createdAt,
        updatedAt: createdAt,
    });
    for (const [i, recId] of SMOKE_RECORD_IDS.entries()) {
        await db.doc(`activityRecords/${recId}`).set({
            orgId: ORG_ID,
            date: `${yearMonth}-0${5 + i}`,
            beneficiaryId: SMOKE_BEN.id,
            beneficiaryName: SMOKE_BEN.name,
            startTime: '10:00',
            endTime: '12:00',
            program: '스모크 프로그램',
            status: 'completed', // 미확인(pending_review) 뱃지 등 다른 스펙 화면에 영향 주지 않도록
            createdAt,
            updatedAt: createdAt,
        });
    }
}

main().then(() => process.exit(0)).catch((err) => { console.error('[refactor-smoke.setup] 실패:', err); process.exit(1); });
