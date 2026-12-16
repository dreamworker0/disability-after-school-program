#!/usr/bin/env node
/**
 * 프론트엔드 정본 → functions 복사본 동기화.
 *
 * functions 는 배포 시 functions/ 디렉터리만 Cloud Build 로 올라가므로 ../src 를 import 하거나
 * file:../ 의존성으로 공유할 수 없다. 그래서 정본을 빌드 전에 복사한다(복사본도 커밋된다 —
 * ts-jest·tsc 가 prebuild 없이도 import 를 해소하도록).
 *
 *   node functions/scripts/sync-shared.mjs          # 복사 (functions prebuild·pretest)
 *   node functions/scripts/sync-shared.mjs --check  # 어긋나면 exit 1 (pre-commit·CI)
 *
 * 경로는 이 파일 위치 기준이라 어느 cwd 에서 실행해도 같다.
 * 정본을 추가하면 이 목록에만 넣는다.
 */
import { copyFileSync, readFileSync } from 'node:fs';
import { dirname, resolve, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

/** [정본, 복사본] — 저장소 루트 기준 */
const SHARED_FILES = [
    ['src/lib/faqData.ts', 'functions/src/utils/faqData.ts'],
    ['src/lib/legalVersions.ts', 'functions/src/utils/legalVersions.ts'],
    ['src/lib/firestore/beneficiaryReferences.ts', 'functions/src/utils/beneficiaryReferences.ts'],
    ['src/lib/miniMarkdown.ts', 'functions/src/utils/miniMarkdown.ts'],
];

// CRLF/LF 차이(Windows autocrlf)는 내용 차이로 보지 않는다.
const normalize = (path) => readFileSync(path, 'utf8').replace(/\r\n/g, '\n');

const checkOnly = process.argv.includes('--check');
const stale = [];

for (const [src, dest] of SHARED_FILES) {
    const srcPath = resolve(repoRoot, src);
    const destPath = resolve(repoRoot, dest);
    if (checkOnly) {
        let same = false;
        try {
            same = normalize(srcPath) === normalize(destPath);
        } catch {
            same = false; // 복사본 없음
        }
        if (!same) stale.push(`${relative(repoRoot, srcPath)} → ${relative(repoRoot, destPath)}`);
    } else {
        copyFileSync(srcPath, destPath);
    }
}

if (checkOnly && stale.length > 0) {
    console.error('❌ functions 복사본이 정본과 다릅니다 (복사본을 직접 고치지 말고 정본을 고친 뒤 동기화):');
    for (const line of stale) console.error(`   ${line}`);
    console.error('   해결: npm run sync:functions-shared  (그리고 복사본도 함께 커밋)');
    process.exit(1);
}
if (checkOnly) console.log(`✅ functions 공유 파일 ${SHARED_FILES.length}개가 정본과 같습니다.`);
