/**
 * 순환 의존성 탐지 스크립트
 *
 * madge 라이브러리를 사용하여 src/ 디렉토리의 .ts/.tsx 파일에서
 * 순환 의존성(circular dependency)을 탐지합니다.
 *
 * 순환 의존성이 발견되면 exit code 1을 반환합니다.
 *
 * ## 사전 요구사항
 * madge를 devDependencies에 추가해야 합니다:
 *   npm install --save-dev madge
 *
 * ## 사용법
 *   npx tsx scripts/check-circular-deps.ts
 *
 * ## CI에서 실행
 * package.json의 scripts에 아래를 추가하세요:
 *   "check:circular": "tsx scripts/check-circular-deps.ts"
 *
 * 그런 다음 CI 워크플로우(.github/workflows/ci.yml)에 step 추가:
 *   - name: Check circular dependencies
 *     run: npm run check:circular
 */

import madge from 'madge';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, '..');

async function checkCircularDependencies(): Promise<void> {
  console.log('🔍 순환 의존성 검사 시작...\n');
  console.log(`  대상 디렉토리: ${path.join(projectRoot, 'src')}`);
  console.log(`  파일 확장자: .ts, .tsx\n`);

  const result = await madge(path.join(projectRoot, 'src'), {
    fileExtensions: ['ts', 'tsx'],
    tsConfig: path.join(projectRoot, 'tsconfig.json'),
    excludeRegExp: [
      /node_modules/,
      /\.test\./,
      /\.spec\./,
      /__tests__/,
      /__mocks__/,
    ],
  });

  const circular = result.circular();

  if (circular.length === 0) {
    console.log('✅ 순환 의존성이 발견되지 않았습니다.\n');
    process.exit(0);
  }

  console.error(`❌ ${circular.length}개의 순환 의존성이 발견되었습니다:\n`);

  circular.forEach((cycle: string[], index: number) => {
    console.error(`  ${index + 1}. ${cycle.join(' → ')} → ${cycle[0]}`);
  });

  console.error(
    '\n순환 의존성은 번들 크기 증가, 초기화 오류, 테스트 어려움을 유발합니다.',
  );
  console.error('위 경로를 확인하고 의존 방향을 정리해 주세요.\n');

  process.exit(1);
}

checkCircularDependencies().catch((error: unknown) => {
  console.error('순환 의존성 검사 중 오류 발생:', error);
  process.exit(1);
});
