// program-delete-in-use.spec.ts 전용 시드 — 별도 tsx 프로세스로 실행한다.
// (playwright 로더 컨텍스트에서 firebase-admin 을 import 하면 gaxios→uuid(ESM override)
//  require 링킹이 깨지므로, 시드처럼 자식 프로세스로 분리한다.)
import {
    AUTH_EMULATOR_HOST,
    FIRESTORE_EMULATOR_HOST,
    E2E_PROJECT_ID,
    ORG_ID,
    GROUP_NAME,
    BENEFICIARIES,
} from './constants';

const PROGRAM_NAME = '걷기운동(E2E)';
const UNUSED_PROGRAM_NAME = '뜨개질(E2E미사용)';

async function main() {
    process.env.FIREBASE_AUTH_EMULATOR_HOST = AUTH_EMULATOR_HOST;
    process.env.FIRESTORE_EMULATOR_HOST = FIRESTORE_EMULATOR_HOST;

    const { initializeApp, getApps } = await import('firebase-admin/app');
    const { getFirestore } = await import('firebase-admin/firestore');
    const app = getApps()[0] ?? initializeApp({ projectId: E2E_PROJECT_ID });
    const db = getFirestore(app);

    const nowIso = new Date('2026-07-01T00:00:00+09:00').toISOString();
    const date = '2026-07-01';

    // 1) 사용 중인 외부 프로그램
    await db.doc('programs/e2e-prog-walk').set({
        orgId: ORG_ID,
        subCategory: PROGRAM_NAME,
        midCategory: '건강',
        mainCategory: '외부',
        isActive: true,
        createdAt: nowIso,
    });
    // 그 프로그램을 사용하는 활동계획 1건 (countProgramUsage 가 잡아야 함)
    await db.doc('activityPlans/e2e-plan-walk').set({
        orgId: ORG_ID,
        date,
        group: GROUP_NAME,
        beneficiaryId: BENEFICIARIES[0].id,
        timeSlot: '오전',
        program: PROGRAM_NAME,
        programMainCategory: '외부',
        programMidCategory: '건강',
        createdBy: 'e2e-admin',
        createdAt: nowIso,
        updatedAt: nowIso,
    });

    // 2) 사용되지 않는 프로그램 (경고 없이 일반 삭제 확인용)
    await db.doc('programs/e2e-prog-unused').set({
        orgId: ORG_ID,
        subCategory: UNUSED_PROGRAM_NAME,
        midCategory: '공예',
        mainCategory: '내부',
        isActive: true,
        createdAt: nowIso,
    });
}

main()
    .then(() => process.exit(0))
    .catch((err) => {
        console.error('[program-delete-in-use.setup] 실패:', err);
        process.exit(1);
    });
