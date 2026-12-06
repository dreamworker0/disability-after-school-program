// payment-threshold.spec.ts 전용 시드 — 별도 tsx 프로세스로 실행한다.
// (playwright 로더에서 firebase-admin import 시 gaxios→uuid(ESM override) 링킹이 깨지므로 분리)
import {
    ORG_ID,
    GROUP_NAME,
    E2E_USERS,
    E2E_PROJECT_ID,
    AUTH_EMULATOR_HOST,
    FIRESTORE_EMULATOR_HOST,
} from './constants';

const now = new Date();
const yearMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
const prev = new Date(now.getFullYear(), now.getMonth() - 1, 1);
const prevYearMonth = `${prev.getFullYear()}-${String(prev.getMonth() + 1).padStart(2, '0')}`;

const BEN_PASS = { id: 'e2e-pt-ben-pass', name: '정산갑' };
const BEN_FAIL = { id: 'e2e-pt-ben-fail', name: '정산을' };

async function main() {
    process.env.FIREBASE_AUTH_EMULATOR_HOST = AUTH_EMULATOR_HOST;
    process.env.FIRESTORE_EMULATOR_HOST = FIRESTORE_EMULATOR_HOST;
    const { initializeApp, getApps } = await import('firebase-admin/app');
    const { getFirestore } = await import('firebase-admin/firestore');
    const app = getApps()[0] ?? initializeApp({ projectId: E2E_PROJECT_ID });
    const db = getFirestore(app);

    const createdAt = new Date('2026-01-01T00:00:00+09:00');

    for (const ben of [BEN_PASS, BEN_FAIL]) {
        await db.doc(`beneficiaries/${ben.id}`).set({
            orgId: ORG_ID,
            name: ben.name,
            birthDate: '1995-03-01',
            gender: '남',
            allottedHours: 132,
            disabilityType: '지적장애',
            group: GROUP_NAME,
            isActive: true,
            assignedStaffUids: [E2E_USERS.employee.uid],
            history: [],
            createdAt,
            updatedAt: createdAt,
        });
    }

    const base = {
        orgId: ORG_ID,
        yearMonth,
        paymentType: '정상결제',
        serviceType: '방과후활동',
        approvedAt: `${yearMonth}-05 10:00:00`,
        startTime: `${yearMonth}-05 09:00:00`,
        endTime: `${yearMonth}-05 18:00:00`,
        uploadedBy: 'e2e-admin',
    };
    await db.collection('voucherPayments').doc('e2e-vp-pass-cur').set({ ...base, beneficiaryName: BEN_PASS.name, amount: 1000000, totalMinutes: 6600 });
    await db.collection('voucherPayments').doc('e2e-vp-fail-cur').set({ ...base, beneficiaryName: BEN_FAIL.name, amount: 900000, totalMinutes: 6000 });

    const prevBase = {
        ...base,
        yearMonth: prevYearMonth,
        approvedAt: `${prevYearMonth}-05 10:00:00`,
        startTime: `${prevYearMonth}-05 09:00:00`,
        endTime: `${prevYearMonth}-05 18:00:00`,
    };
    await db.collection('voucherPayments').doc('e2e-vp-pass-prev').set({ ...prevBase, beneficiaryName: BEN_PASS.name, amount: 1000000, totalMinutes: 6600 });
}

main().then(() => process.exit(0)).catch((err) => { console.error('[payment-threshold.setup] 실패:', err); process.exit(1); });
