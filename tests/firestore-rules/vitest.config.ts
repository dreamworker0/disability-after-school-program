import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    globals: true,
    include: ['tests/firestore-rules/**/*.test.ts'],
    testTimeout: 15000,
    hookTimeout: 30000,
    // 모든 룰 테스트를 단일 에뮬레이터에 대해 순차 실행 (Vitest 4: poolOptions.forks 제거됨)
    fileParallelism: false,
  },
});
