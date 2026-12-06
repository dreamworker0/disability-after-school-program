// bulk-absence.spec.ts 전용 시드 — 별도 tsx 프로세스로 실행한다.
// (playwright 로더에서 firebase-admin import 시 gaxios→uuid(ESM override) 링킹이 깨지므로 분리)
//
// 공유 시드(홍길동/김이음)와 섞이지 않도록 전용 이용자를 쓰고, 반편성은 고정 과거 달(2026-03)에만
// 만든다 — 다른 스펙은 당월/전월만 보므로 이 이용자·기록·휴일이 그쪽 화면에 끼어들지 않는다.
import {
    ORG_ID,
    GROUP_NAME,
    E2E_USERS,
    E2E_PROJECT_ID,
    AUTH_EMULATOR_HOST,
    FIRESTORE_EMULATOR_HOST,
} from './constants';
import { BA_MANUAL_HIDDEN, BA_BENEFICIARY, BA_MATCH_ID, BA_HOLIDAY, BA_EXISTING_RECORD, BA_YEAR_MONTH } from './bulk-absence.fixtures';

async function main() {
    process.env.FIREBASE_AUTH_EMULATOR_HOST = AUTH_EMULATOR_HOST;
    process.env.FIRESTORE_EMULATOR_HOST = FIRESTORE_EMULATOR_HOST;
    const { initializeApp, getApps } = await import('firebase-admin/app');
    const { getFirestore, Timestamp } = await import('firebase-admin/firestore');
    const app = getApps()[0] ?? initializeApp({ projectId: E2E_PROJECT_ID });
    const db = getFirestore(app);

    const createdAt = Timestamp.fromDate(new Date('2026-01-01T00:00:00+09:00'));

    // 이전 실행이 정리 전에 죽었을 때를 대비해 이 이용자의 기록을 먼저 비운다.
    const leftovers = await db.collection('activityRecords')
        .where('beneficiaryId', '==', BA_BENEFICIARY.id).get();
    await Promise.all(leftovers.docs.map(d => d.ref.delete()));

    // 1) 전용 이용자
    await db.doc(`beneficiaries/${BA_BENEFICIARY.id}`).set({
        orgId: ORG_ID,
        name: BA_BENEFICIARY.name,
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

    // 2) 고정 달 반편성 — 활동기록 화면의 결석 모달 이용인 목록(activeClients)은 그 달
    //    반편성이 있는 이용자만 보여 준다.
    await db.doc(`classMatchings/${BA_MATCH_ID}`).set({
        id: BA_MATCH_ID,
        organizationId: ORG_ID,
        yearMonth: BA_YEAR_MONTH,
        group: GROUP_NAME,
        beneficiaryId: BA_BENEFICIARY.id,
        staffId: E2E_USERS.employee.uid,
        staffIds: [E2E_USERS.employee.uid],
        createdAt: '2026-01-01T00:00:00.000Z',
    });

    // 3) 기관 커스텀 휴일 — 기간 안 평일 하루를 휴무로 만들어 공휴일 제외 동작을 검증한다.
    //    (에뮬레이터에는 system/holidays 가 없어 법정 공휴일 맵은 비어 있다)
    await db.doc(`organizations/${ORG_ID}/customHolidays/${BA_HOLIDAY.id}`).set({
        date: BA_HOLIDAY.date,
        name: BA_HOLIDAY.name,
        createdAt,
    });

    // 4) 기간 안의 기존 실적(completed) 1건 — 이 날은 결석 등록에서 건너뛰어야 한다.
    await db.doc(`activityRecords/${BA_EXISTING_RECORD.id}`).set({
        orgId: ORG_ID,
        beneficiaryId: BA_BENEFICIARY.id,
        beneficiaryName: BA_BENEFICIARY.name,
        date: BA_EXISTING_RECORD.date,
        timeSlot: '오전',
        programCategory: '산책',
        startTime: '10:00',
        endTime: '12:00',
        status: 'completed',
        supportContent: '기존 실적',
        paymentApproved: false,
        paymentModified: false,
        createdBy: E2E_USERS.admin.uid,
        createdAt,
        updatedAt: createdAt,
    });

    // 5) 같은 날 관리자가 숨긴 계획 칸 — 일괄 등록 표식이 없으므로 되돌리기에서 남아야 한다.
    await db.doc(`activityRecords/${BA_MANUAL_HIDDEN.id}`).set({
        orgId: ORG_ID,
        beneficiaryId: BA_BENEFICIARY.id,
        beneficiaryName: BA_BENEFICIARY.name,
        date: BA_MANUAL_HIDDEN.date,
        timeSlot: BA_MANUAL_HIDDEN.timeSlot,
        programCategory: '',
        startTime: '',
        endTime: '',
        status: 'hidden',
        supportContent: '',
        paymentApproved: false,
        paymentModified: false,
        createdBy: E2E_USERS.admin.uid,
        createdAt,
        updatedAt: createdAt,
    });
}

main().then(() => process.exit(0)).catch((err) => { console.error('[bulk-absence.setup] 실패:', err); process.exit(1); });
