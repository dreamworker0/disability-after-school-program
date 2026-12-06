// bulk-absence.spec.ts 전용 정리 — 별도 tsx 프로세스로 실행한다.
// 공유 에뮬레이터를 깨끗이: 전용 이용자·반편성·기관 휴일·그 이용자의 활동기록 전부 제거.
import {
    ORG_ID,
    E2E_PROJECT_ID,
    AUTH_EMULATOR_HOST,
    FIRESTORE_EMULATOR_HOST,
} from './constants';
import { BA_BENEFICIARY, BA_MATCH_ID, BA_HOLIDAY } from './bulk-absence.fixtures';

async function main() {
    process.env.FIREBASE_AUTH_EMULATOR_HOST = AUTH_EMULATOR_HOST;
    process.env.FIRESTORE_EMULATOR_HOST = FIRESTORE_EMULATOR_HOST;
    const { initializeApp, getApps } = await import('firebase-admin/app');
    const { getFirestore } = await import('firebase-admin/firestore');
    const app = getApps()[0] ?? initializeApp({ projectId: E2E_PROJECT_ID });
    const db = getFirestore(app);

    const records = await db.collection('activityRecords')
        .where('beneficiaryId', '==', BA_BENEFICIARY.id).get();
    await Promise.all(records.docs.map(d => d.ref.delete()));
    await db.doc(`organizations/${ORG_ID}/customHolidays/${BA_HOLIDAY.id}`).delete();
    await db.doc(`classMatchings/${BA_MATCH_ID}`).delete();
    await db.doc(`beneficiaries/${BA_BENEFICIARY.id}`).delete();
}

main().then(() => process.exit(0)).catch((err) => { console.error('[bulk-absence.teardown] 실패:', err); process.exit(1); });
