// Auth·Firestore 에뮬레이터에 E2E 기준 데이터를 시드한다.
// firestore.rules가 Custom Claims(role/orgId)로 검증하므로 클레임 설정이 필수다.
// 실행 전 이전 데이터를 전부 비워 매 실행이 결정적(deterministic)이도록 한다.
import {
    AUTH_EMULATOR_HOST,
    FIRESTORE_EMULATOR_HOST,
    E2E_PROJECT_ID,
    ORG_ID,
    ORG_NAME,
    GROUP_NAME,
    E2E_USERS,
    BENEFICIARIES,
} from './constants';

async function clearEmulatorData() {
    const targets = [
        {
            name: 'Auth',
            url: `http://${AUTH_EMULATOR_HOST}/emulator/v1/projects/${E2E_PROJECT_ID}/accounts`,
        },
        {
            name: 'Firestore',
            url: `http://${FIRESTORE_EMULATOR_HOST}/emulator/v1/projects/${E2E_PROJECT_ID}/databases/(default)/documents`,
        },
    ];
    for (const t of targets) {
        const res = await fetch(t.url, { method: 'DELETE' });
        if (!res.ok) {
            throw new Error(`${t.name} 에뮬레이터 데이터 초기화 실패: HTTP ${res.status}`);
        }
    }
}

export async function seedEmulators(): Promise<void> {
    // Admin SDK가 에뮬레이터를 바라보도록 import 이전에 환경변수를 설정해야 하므로
    // firebase-admin은 동적 import 한다.
    process.env.FIREBASE_AUTH_EMULATOR_HOST = AUTH_EMULATOR_HOST;
    process.env.FIRESTORE_EMULATOR_HOST = FIRESTORE_EMULATOR_HOST;

    await clearEmulatorData();

    const { initializeApp, getApps } = await import('firebase-admin/app');
    const { getAuth } = await import('firebase-admin/auth');
    const { getFirestore, Timestamp } = await import('firebase-admin/firestore');

    const app = getApps()[0] ?? initializeApp({ projectId: E2E_PROJECT_ID });
    const auth = getAuth(app);
    const db = getFirestore(app);

    const now = new Date();
    const yearMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    // useUserSync는 createdAt이 5초 이내면 신규가입으로 보고 기관 감시를 지연하므로 과거 시각 사용
    const createdAt = Timestamp.fromDate(new Date('2026-01-01T00:00:00+09:00'));

    // 1. Auth 사용자 + Custom Claims (firestore.rules의 request.auth.token.role/orgId)
    for (const user of Object.values(E2E_USERS)) {
        await auth.createUser({
            uid: user.uid,
            email: user.email,
            password: user.password,
            displayName: user.name,
            emailVerified: true,
        });
        await auth.setCustomUserClaims(user.uid, { role: user.role, orgId: ORG_ID });
    }

    // 2. users/{uid} 문서
    for (const user of Object.values(E2E_USERS)) {
        await db.doc(`users/${user.uid}`).set({
            name: user.name,
            email: user.email,
            role: user.role,
            organizationId: ORG_ID,
            status: 'active',
            createdAt,
        });
    }

    // 3. 기관 (status: 'approved' 가 아니면 로그인 후 차단 화면으로 빠진다)
    await db.doc(`organizations/${ORG_ID}`).set({
        name: ORG_NAME,
        status: 'approved',
        applicantUid: E2E_USERS.admin.uid,
        applicantEmail: E2E_USERS.admin.email,
        inviteCode: 'E2E001',
        beneficiaryGroups: [GROUP_NAME],
        groupHistory: [{ yearMonth, groups: [GROUP_NAME] }],
        employeeMenuPermissions: {},
        createdAt,
    });

    // 4. 이용자 (orgId 격리 필드 주의)
    for (const ben of BENEFICIARIES) {
        await db.doc(`beneficiaries/${ben.id}`).set({
            orgId: ORG_ID,
            name: ben.name,
            birthDate: '1995-03-01',
            gender: ben.gender,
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

    // 5. 반편성 — 지원사↔이용자 연결 (organizationId 격리 필드 주의)
    for (const ben of BENEFICIARIES) {
        const matchId = `e2e-match-${ben.id}`;
        await db.doc(`classMatchings/${matchId}`).set({
            id: matchId,
            organizationId: ORG_ID,
            yearMonth,
            group: GROUP_NAME,
            beneficiaryId: ben.id,
            staffId: E2E_USERS.employee.uid,
            staffIds: [E2E_USERS.employee.uid],
            createdAt: now.toISOString(),
        });
    }

    console.info(
        `[seed] 완료 — org=${ORG_ID}, users=${Object.keys(E2E_USERS).length}, beneficiaries=${BENEFICIARIES.length}, yearMonth=${yearMonth}`
    );
}
