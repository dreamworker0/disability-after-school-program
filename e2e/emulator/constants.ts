// E2E 에뮬레이터 테스트 공용 상수.
// demo- 접두사 프로젝트는 Firebase CLI가 오프라인 전용으로 취급하므로
// 어떤 경우에도 운영 백엔드에 닿지 않는다.
export const E2E_PROJECT_ID = 'demo-e2e-disability';

export const AUTH_EMULATOR_HOST = '127.0.0.1:9099';
export const FIRESTORE_EMULATOR_HOST = '127.0.0.1:8080';

/** 에뮬레이터 전용 dev 서버 포트 (기존 mock E2E의 5173과 분리) */
export const DEV_SERVER_PORT = 5180;

export const ORG_ID = 'e2e-org';
export const ORG_NAME = 'E2E 테스트기관';
export const GROUP_NAME = 'A반';

export const E2E_USERS = {
    admin: {
        uid: 'e2e-admin',
        email: 'admin@e2e.test',
        password: 'e2e-Admin!234',
        name: '김관리',
        role: 'admin',
    },
    employee: {
        uid: 'e2e-employee',
        email: 'employee@e2e.test',
        password: 'e2e-Employee!234',
        name: '박지원',
        role: 'employee',
    },
} as const;

export const BENEFICIARIES = [
    { id: 'e2e-ben-1', name: '홍길동', gender: '남' },
    { id: 'e2e-ben-2', name: '김이음', gender: '여' },
] as const;
