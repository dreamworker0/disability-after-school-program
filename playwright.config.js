import { defineConfig } from '@playwright/test';

const isCI = !!process.env.CI;

export default defineConfig({
    testDir: './e2e',
    // 에뮬레이터 기반 스위트는 별도 구성(playwright.emulator.config.ts)으로만 실행
    testIgnore: '**/emulator/**',
    timeout: 30000,
    retries: isCI ? 2 : 1,
    use: {
        baseURL: isCI ? 'http://localhost:4173' : 'http://localhost:5173',
        headless: true,
        screenshot: 'only-on-failure',
    },
    webServer: {
        command: isCI ? 'npx vite preview --port 4173' : 'npm run dev',
        port: isCI ? 4173 : 5173,
        reuseExistingServer: !isCI,
        // E2E mock auth(useAuth.tsx)는 VITE_E2E_MOCK=true 빌드에서만 활성화.
        // 로컬은 dev 서버가 이 env 를 읽고, CI 는 빌드 단계(ci.yml)에서 주입한다.
        // 배포 빌드에는 이 플래그가 없어 mock 경로가 번들에서 제거된다.
        env: { VITE_E2E_MOCK: 'true' },
    },
});
