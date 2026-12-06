// 로컬 개발용 에뮬레이터 시드 (npm run db-seed)
// 스키마 기준은 검증된 E2E 시드(e2e/emulator/seed.ts) — 컬렉션/필드를 바꿀 때 양쪽을 함께 갱신할 것.
// firestore.rules가 Custom Claims(role/orgId)로 검증하므로 클레임 설정이 필수다.
// 활동계획/기록은 스키마가 자주 변하므로 시드하지 않는다 — 로그인 후 UI로 생성해서 쓴다.
// 런타임 API 는 서브패스에서 — ESM 에서는 `import admin from 'firebase-admin'` 의 default 에
// `.firestore`·`.auth`·`.apps` 가 없다 (사유: scripts/migrate-template.ts 상단 주석).
import { getApps, initializeApp } from 'firebase-admin/app';
import { getFirestore, Timestamp } from 'firebase-admin/firestore';
import { getAuth } from 'firebase-admin/auth';
import { DEFAULT_ALLOTTED_HOURS } from '../src/constants/allottedHours';

// 로컬 에뮬레이터 포트 설정 (하드코딩 — 프로덕션에 닿지 않게 하는 안전장치)
process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:8080';
process.env.FIREBASE_AUTH_EMULATOR_HOST = '127.0.0.1:9099';

if (getApps().length === 0) {
    initializeApp({ projectId: 'demo-project' });
}

const db = getFirestore();
const auth = getAuth();

const ORG_ID = 'org-demo-123';
const GROUP_NAME = 'A반';

const USERS = [
    { uid: 'admin-123', email: 'admin@test.com', password: 'password', role: 'admin', name: '관리자김' },
    { uid: 'emp-123', email: 'employee@test.com', password: 'password', role: 'employee', name: '직원이' },
    { uid: 'emp-456', email: 'employee2@test.com', password: 'password', role: 'employee', name: '직원박' },
] as const;

const BENEFICIARIES = [
    { id: 'ben-1', name: '홍길동', gender: '남', disabilityType: '발달장애', staffUids: ['emp-123'] },
    { id: 'ben-2', name: '이순신', gender: '남', disabilityType: '지체장애', staffUids: ['emp-123'] },
    { id: 'ben-3', name: '강감찬', gender: '남', disabilityType: '발달장애', staffUids: ['emp-456'] },
] as const;

async function seed() {
    console.log('🌱 데이터 시딩 시작...');

    const now = new Date();
    const yearMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    // useUserSync가 createdAt이 방금이면 신규가입으로 취급하므로 과거 시각 사용 (e2e 시드와 동일한 이유)
    const createdAt = Timestamp.fromDate(new Date('2026-01-01T00:00:00+09:00'));

    // 1. 기관 — status: 'approved' 가 아니면 로그인 후 차단 화면으로 빠진다
    await db.collection('organizations').doc(ORG_ID).set({
        name: '테스트 장애청소년방과후활동센터',
        status: 'approved',
        applicantUid: USERS[0].uid,
        applicantEmail: USERS[0].email,
        inviteCode: 'DEV001',
        beneficiaryGroups: [GROUP_NAME],
        groupHistory: [{ yearMonth, groups: [GROUP_NAME] }],
        employeeMenuPermissions: {},
        createdAt,
    });
    console.log(' - 조직 생성 완료');

    // 2. Auth 사용자 + Custom Claims (firestore.rules의 request.auth.token.role/orgId) + users 문서
    for (const u of USERS) {
        try {
            await auth.createUser({
                uid: u.uid,
                email: u.email,
                password: u.password,
                displayName: u.name,
                emailVerified: true,
            });
        } catch (e: unknown) {
            const err = e as { code?: string };
            if (err.code !== 'auth/uid-already-exists') {
                console.error('Auth Error:', e);
            }
        }
        await auth.setCustomUserClaims(u.uid, { role: u.role, orgId: ORG_ID });
        await db.collection('users').doc(u.uid).set({
            name: u.name,
            email: u.email,
            role: u.role,
            organizationId: ORG_ID,
            status: 'active',
            createdAt,
        });
    }
    console.log(' - 유저 생성 완료 (Custom Claims 포함)');

    // 3. 이용자 (컬렉션명 beneficiaries, 격리 필드는 orgId — §3.3 대조표)
    for (const b of BENEFICIARIES) {
        await db.collection('beneficiaries').doc(b.id).set({
            orgId: ORG_ID,
            name: b.name,
            birthDate: '1995-03-01',
            gender: b.gender,
            allottedHours: DEFAULT_ALLOTTED_HOURS,
            disabilityType: b.disabilityType,
            group: GROUP_NAME,
            isActive: true,
            assignedStaffUids: [...b.staffUids],
            history: [],
            createdAt,
            updatedAt: createdAt,
        });
    }
    console.log(' - 이용자 생성 완료');

    // 4. 반편성 — 지원사↔이용자 연결 (격리 필드는 organizationId)
    for (const b of BENEFICIARIES) {
        const matchId = `dev-match-${b.id}`;
        await db.collection('classMatchings').doc(matchId).set({
            id: matchId,
            organizationId: ORG_ID,
            yearMonth,
            group: GROUP_NAME,
            beneficiaryId: b.id,
            staffId: b.staffUids[0],
            staffIds: [...b.staffUids],
            createdAt: now.toISOString(),
        });
    }
    console.log(' - 반편성 생성 완료');

    console.log(`✅ 데이터 시딩 완료! (org=${ORG_ID}, 계정: admin@test.com / employee@test.com, 비밀번호 password)`);
}

seed().then(() => process.exit(0)).catch(e => {
    console.error(e);
    process.exit(1);
});
