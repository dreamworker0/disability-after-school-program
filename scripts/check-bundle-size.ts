/**
 * 번들 크기 모니터링 스크립트
 * 빌드 후 dist/assets/ 내 JS/CSS 파일의 gzip 크기를 합산하여 예산 초과 시 실패(exit 1)
 *
 * 사용법: node scripts/check-bundle-size.js (postbuild에서 자동 실행)
 *
 * 실제 전송량은 gzip(또는 brotli) 기준이므로 raw 바이트가 아닌 gzip 크기로 예산을 강제한다.
 * 예산을 초과하면 process.exit(1) 로 빌드/CI 를 실패시킨다.
 */
import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DIST_DIR = path.resolve(__dirname, '..', 'dist', 'assets');

// 예산 설정 (gzip 바이트). 현재 합계(~1.3MB gz)보다 여유를 두되 회귀를 잡는 실효 상한.
const BUDGETS = {
    js: 1800 * 1024,  // JS 전체 gzip: 1800KB (code-split 청크 포함)
    css: 60 * 1024,   // CSS 전체 gzip: 60KB
};

// 청크별 개별 예산 (gzip 바이트). 총량만 보면 특정 대형 청크가 슬금슬금 커져도
// 다른 청크 감소분에 가려 안 잡힌다. 무거운 청크는 개별 상한으로 회귀를 조기 포착한다.
// 키는 청크 파일명 접두사(`<prefix>-<hash>.js`). 접두사가 바뀌면 아래 경고로 드러난다.
const CHUNK_BUDGETS: Record<string, number> = {
    'excel': 270 * 1024,                 // 현재 ~250.7KB
    'firebase-db': 175 * 1024,           // 현재 ~160.2KB
    'xlsx': 165 * 1024,                  // 현재 ~155.6KB
    'voucherParser.worker': 130 * 1024,  // 현재 ~119.9KB
};

interface FileInfo {
    name: string;
    size: number;     // raw
    gzipSize: number; // gzip
    sizeKB: string;   // gzip 표시용
}

function gzipSizeOf(filePath: string): number {
    return zlib.gzipSync(fs.readFileSync(filePath)).length;
}

function getFileSizes(dir: string): { js: FileInfo[]; css: FileInfo[] } {
    const result: { js: FileInfo[]; css: FileInfo[] } = { js: [], css: [] };

    if (!fs.existsSync(dir)) {
        console.warn('⚠️  dist/assets 디렉터리가 없습니다. 먼저 빌드를 실행하세요.');
        process.exit(0);
    }

    const files = fs.readdirSync(dir);
    for (const file of files) {
        const filePath = path.join(dir, file);
        const stat = fs.statSync(filePath);
        if (!stat.isFile()) continue;

        const ext = path.extname(file).toLowerCase();
        if (ext !== '.js' && ext !== '.css') continue;

        const gzipSize = gzipSizeOf(filePath);
        const info: FileInfo = {
            name: file,
            size: stat.size,
            gzipSize,
            sizeKB: (gzipSize / 1024).toFixed(1),
        };
        if (ext === '.js') result.js.push(info);
        else result.css.push(info);
    }

    return result;
}

function formatSize(bytes: number): string {
    return (bytes / 1024).toFixed(1) + ' KB';
}

function main(): void {
    console.log('\n📦 번들 크기 리포트 (gzip 기준)');
    console.log('─'.repeat(60));

    const files = getFileSizes(DIST_DIR);
    let overBudget = false;

    // JS 리포트
    const jsTotal = files.js.reduce((sum, f) => sum + f.gzipSize, 0);
    console.log(`\n📄 JavaScript (${files.js.length}개 파일, gzip)`);
    files.js
        .sort((a, b) => b.gzipSize - a.gzipSize)
        .forEach(f => console.log(`   ${f.sizeKB.padStart(8)} KB  ${f.name}`));
    console.log(`   ${'─'.repeat(10)}`);
    console.log(`   ${formatSize(jsTotal).padStart(8)}     Total JS (gzip)`);

    if (jsTotal > BUDGETS.js) {
        console.log(`   ❌ JS gzip 예산 초과! (${formatSize(jsTotal)} / ${formatSize(BUDGETS.js)})`);
        overBudget = true;
    } else {
        console.log(`   ✅ JS gzip 예산 이내 (${formatSize(jsTotal)} / ${formatSize(BUDGETS.js)})`);
    }

    // 청크별 개별 예산 검사
    console.log(`\n   · 대형 청크 개별 예산`);
    for (const [prefix, budget] of Object.entries(CHUNK_BUDGETS)) {
        const chunk = files.js.find(f => f.name.startsWith(prefix + '-'));
        if (!chunk) {
            // 추적 대상 청크가 사라지면(이름 변경·제거) 경고만 하고 통과시키면 예산 검사가
            // 조용히 무력화된다. 빌드를 실패시켜 CHUNK_BUDGETS 갱신을 강제한다.
            console.log(`     ❌ 청크 '${prefix}' 를 찾지 못함 — 청크명 변경 시 CHUNK_BUDGETS 갱신 필요`);
            overBudget = true;
            continue;
        }
        if (chunk.gzipSize > budget) {
            console.log(`     ❌ '${prefix}' 예산 초과! (${formatSize(chunk.gzipSize)} / ${formatSize(budget)})`);
            overBudget = true;
        } else {
            console.log(`     ✅ '${prefix}' (${formatSize(chunk.gzipSize)} / ${formatSize(budget)})`);
        }
    }

    // CSS 리포트
    const cssTotal = files.css.reduce((sum, f) => sum + f.gzipSize, 0);
    console.log(`\n🎨 CSS (${files.css.length}개 파일, gzip)`);
    files.css
        .sort((a, b) => b.gzipSize - a.gzipSize)
        .forEach(f => console.log(`   ${f.sizeKB.padStart(8)} KB  ${f.name}`));
    console.log(`   ${'─'.repeat(10)}`);
    console.log(`   ${formatSize(cssTotal).padStart(8)}     Total CSS (gzip)`);

    if (cssTotal > BUDGETS.css) {
        console.log(`   ❌ CSS gzip 예산 초과! (${formatSize(cssTotal)} / ${formatSize(BUDGETS.css)})`);
        overBudget = true;
    } else {
        console.log(`   ✅ CSS gzip 예산 이내 (${formatSize(cssTotal)} / ${formatSize(BUDGETS.css)})`);
    }

    // 합계
    const total = jsTotal + cssTotal;
    console.log(`\n📊 총 번들 크기(gzip): ${formatSize(total)}`);
    console.log('─'.repeat(60));

    if (overBudget) {
        console.error('❌ gzip 예산을 초과했습니다. 번들 최적화 후 다시 시도하세요.\n');
        process.exit(1);
    }
    console.log('✅ 모든 번들 크기가 gzip 예산 이내입니다.\n');
}

main();
