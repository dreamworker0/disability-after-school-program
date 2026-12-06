import { defineConfig } from '@playwright/test';
import { DEV_SERVER_PORT, E2E_PROJECT_ID } from './e2e/emulator/constants';

const isCI = !!process.env.CI;

// Firebase 에뮬레이터(Auth/Firestore) 기반 E2E 구성.
// 실행: npm run test:e2e:emulator  (firebase emulators:exec 가 에뮬레이터 수명주기를 관리)
//
// 기존 playwright.config.js(mock 인증)와 분리된 이유:
//  - dev 서버 env가 다르다 (VITE_USE_EMULATORS + demo 프로젝트 ID 오버라이드)
//  - 에뮬레이터가 없으면 전부 실패하므로 기본 `npm run test:e2e`에 섞지 않는다
export default defineConfig({
    testDir: './e2e/emulator',
    timeout: 60000,
    retries: isCI ? 2 : 0,
    // 시드 데이터를 공유하지만 모든 테스트가 읽기 전용이거나 자기 데이터만 만지므로 병렬 허용
    fullyParallel: true,
    globalSetup: './e2e/emulator/global-setup.ts',
    use: {
        baseURL: `http://localhost:${DEV_SERVER_PORT}`,
        headless: true,
        screenshot: 'only-on-failure',
    },
    webServer: {
        command: `npx vite --port ${DEV_SERVER_PORT} --strictPort`,
        port: DEV_SERVER_PORT,
        reuseExistingServer: false,
        env: {
            // 에뮬레이터 연결 게이트 (src/lib/firebase.ts)
            VITE_USE_EMULATORS: 'true',
            // demo-* 프로젝트로 덮어써 운영 백엔드 접근을 원천 차단.
            // (OS 환경변수가 .env 파일보다 우선하는 Vite 규칙을 이용)
            VITE_FIREBASE_PROJECT_ID: E2E_PROJECT_ID,
            VITE_FIREBASE_API_KEY: 'demo-api-key',
            VITE_FIREBASE_AUTH_DOMAIN: `${E2E_PROJECT_ID}.firebaseapp.com`,
            VITE_FIREBASE_STORAGE_BUCKET: `${E2E_PROJECT_ID}.appspot.com`,
            VITE_FIREBASE_MESSAGING_SENDER_ID: '000000000000',
            VITE_FIREBASE_APP_ID: '1:000000000000:web:e2e',
        },
    },
});
