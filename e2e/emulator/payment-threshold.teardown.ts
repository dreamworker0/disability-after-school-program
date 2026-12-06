// payment-threshold.spec.ts 전용 정리 — 별도 tsx 프로세스로 실행한다.
// 공유 에뮬레이터를 깨끗이: 전용 이용자/바우처/저장한 기준 제거(다른 스펙 오염 방지).
import {
    ORG_ID,
    E2E_PROJECT_ID,
    AUTH_EMULATOR_HOST,
    FIRESTORE_EMULATOR_HOST,
} from './constants';

const BEN_IDS = ['e2e-pt-ben-pass', 'e2e-pt-ben-fail'];
const VOUCHER_IDS = ['e2e-vp-pass-cur', 'e2e-vp-fail-cur', 'e2e-vp-pass-prev'];

async function main() {
    process.env.FIREBASE_AUTH_EMULATOR_HOST = AUTH_EMULATOR_HOST;
    process.env.FIRESTORE_EMULATOR_HOST = FIRESTORE_EMULATOR_HOST;
    const { initializeApp, getApps } = await import('firebase-admin/app');
    const { getFirestore } = await import('firebase-admin/firestore');
    const app = getApps()[0] ?? initializeApp({ projectId: E2E_PROJECT_ID });
    const db = getFirestore(app);

    for (const id of VOUCHER_IDS) await db.collection('voucherPayments').doc(id).delete();
    for (const id of BEN_IDS) await db.doc(`beneficiaries/${id}`).delete();
    const tSnap = await db.collection('organizations').doc(ORG_ID).collection('paymentThresholdSettings').get();
    await Promise.all(tSnap.docs.map(d => d.ref.delete()));
}

main().then(() => process.exit(0)).catch((err) => { console.error('[payment-threshold.teardown] 실패:', err); process.exit(1); });
