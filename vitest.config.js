import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'url';


export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url))
    }
  },
  test: {
    pool: 'threads',
    environment: 'jsdom',
    globals: true,
    // 기본 5초는 CPU 경합(lint·tsc 동시 실행, CI 러너) 시 jsdom 테스트가 로직과 무관하게
    // 타임아웃되는 간헐 실패를 낸다 (useSettings.test.ts 에서 관측). 실제 행잉은 여전히 잡힌다.
    testTimeout: 15000,
    setupFiles: ['./src/__tests__/setup.ts'],
    // .claude/** — Claude Code 가 저장소 안에 만드는 워크트리(.claude/worktrees/*)의 테스트 사본이
    // 로컬 실행에 섞여 중복 실행·에뮬레이터 연결 실패(rules 테스트)를 낸다. CI 클론에는 없다.
    exclude: ['**/node_modules/**', '**/e2e/**', '**/functions/**', 'tests/firestore-rules/**', '**/.claude/**'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'text-summary', 'json', 'lcov'],
      // 임계값은 "실측 커버리지 바로 아래"로 유지하는 래칫(ratchet) 방식이다.
      // 테스트를 추가해 실측이 오르면 임계값도 따라 올린다. 내리는 변경은 금지.
      // 실행마다 ±0.2%p 흔들리므로 "실측 − 0.5 의 내림"으로 둔다.
      // (2026-10-14 실측 #4: 전역 L29.55/S29.53/F22.88/B24.08, hooks L35.82/S35.20/F32.72/B36.72,
      //  firestore L45.91/S46.33/F41.64/B56.76 — useEmployeeManager·useDepartmentManager 테스트 반영)
      thresholds: {
        // 전역(Global) 임계값
        lines: 29,
        statements: 29,
        functions: 22,
        branches: 23,
        // hooks
        'src/hooks/**': {
          lines: 35,
          functions: 32,
          branches: 36,
          statements: 34
        },
        // firestore
        'src/lib/firestore/**': {
          lines: 45,
          functions: 41,
          branches: 56,
          statements: 45
        }
      },
      include: ['src/**/*.{ts,tsx}'],
      exclude: ['src/__tests__/**', 'src/types/**', 'src/main.tsx', 'src/sw.ts', 'src/vite-env.d.ts', 'src/components/common/UpdatePrompt.tsx', 'src/components/common/InstallPrompt.tsx', 'src/components/common/IOSInstallPrompt.tsx']
    }
  }
});
