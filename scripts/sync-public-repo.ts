#!/usr/bin/env node
/**
 * 공개 저장소 동기화 — 비공개 개발 저장소의 master 를 "이력 없이" 공개 저장소에 반영한다.
 *
 * 왜 따로 하나: 이 저장소의 커밋 이력·PR 참조에는 실제 이용자 정보가 담긴 파일이 남아 있어
 * 저장소 자체는 공개로 바꾸지 않는다(docs/방과후-분기-체크리스트.md §4). 공개본은
 * dreamworker0/disability-after-school-program 에 동기화할 때마다 커밋 1개씩 쌓는다.
 * 비공개 저장소의 커밋은 공개본에 올라가지 않는다(새 커밋의 부모는 공개본의 이전 커밋이다).
 *
 * 실행:
 *   npm run sync:public             시험 실행(기본) — 무엇이 바뀌고 빠지는지만 보여 준다
 *   npm run sync:public -- --push   실제로 공개 저장소에 푸시한다
 *   옵션: --ref <커밋|브랜치>(기본 origin/master), --keep(임시 폴더를 지우지 않음)
 *
 * 멈추는 경우(종료 코드 1):
 *   - 공개 저장소의 GitHub Actions 가 켜져 있다(배포 워크플로가 돌면 안 된다)
 *   - LICENSE 가 없다
 *   - 비밀키·주민등록번호·실제 전화번호로 보이는 값이 있다 (scripts/lib/publicSync.ts)
 * 표·문서·백업·환경변수 파일은 내용과 상관없이 빼고, 뺀 목록을 출력한다.
 * 절차와 배경은 OPERATIONS.md §5.4.
 */
import { execFileSync } from 'child_process';
import { mkdtempSync, readFileSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { dirname, join, resolve } from 'path';
import { fileURLToPath, pathToFileURL } from 'url';
import { excludeReason, isBinary, scanContent, type Finding } from './lib/publicSync';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..');

const PUBLIC_REPO = 'dreamworker0/disability-after-school-program';
const PUBLIC_URL = `https://github.com/${PUBLIC_REPO}.git`;
const PUBLIC_BRANCH = 'master';
/** 공개 커밋 작성자 — 개인 메일 대신 GitHub noreply 주소를 쓴다. */
const AUTHOR_NAME = 'dreamworker0';
const AUTHOR_EMAIL = '97375195+dreamworker0@users.noreply.github.com';

interface Options {
    push: boolean;
    keep: boolean;
    ref: string;
}

function parseArgs(argv: string[]): Options {
    const options: Options = { push: false, keep: false, ref: 'origin/master' };
    for (let i = 0; i < argv.length; i++) {
        const arg = argv[i];
        if (arg === '--push') options.push = true;
        else if (arg === '--keep') options.keep = true;
        else if (arg === '--ref') options.ref = argv[++i] ?? '';
        else throw new Error(`알 수 없는 옵션: ${arg}`);
    }
    if (!options.ref) throw new Error('--ref 뒤에 커밋이나 브랜치를 적어 주세요.');
    return options;
}

function run(cmd: string, args: string[], cwd: string, input?: string): string {
    return execFileSync(cmd, args, {
        cwd,
        input,
        encoding: 'utf8',
        stdio: ['pipe', 'pipe', 'pipe'],
        // 한글 경로를 따옴표·8진수 이스케이프 없이 받고, 경로를 글롭으로 해석하지 않는다
        env: { ...process.env, GIT_LITERAL_PATHSPECS: '1' },
        maxBuffer: 64 * 1024 * 1024,
    });
}

const git = (cwd: string, ...args: string[]) => run('git', ['-c', 'core.quotepath=false', ...args], cwd).trim();

/** 중단 사유. 던져서 finally(임시 폴더 정리)가 돌게 하고, 맨 바깥에서 종료 코드 1로 끝낸다. */
class SyncAbort extends Error {}

function fail(message: string): never {
    throw new SyncAbort(message);
}

function checkActionsDisabled(): void {
    let enabled: string;
    try {
        enabled = run('gh', ['api', `repos/${PUBLIC_REPO}/actions/permissions`, '--jq', '.enabled'], ROOT).trim();
    } catch (error) {
        fail(`공개 저장소 Actions 설정을 읽지 못했습니다. gh 로그인 상태를 확인하세요.\n   ${String(error)}`);
    }
    if (enabled !== 'false') {
        fail(
            `공개 저장소의 GitHub Actions 가 켜져 있습니다. 배포 워크플로가 돌 수 있어 중단합니다.\n` +
            `   끄기: gh api -X PUT repos/${PUBLIC_REPO}/actions/permissions -F enabled=false`,
        );
    }
}

function main(): void {
    const options = parseArgs(process.argv.slice(2));
    console.log(`🔁 공개 저장소 동기화 ${options.push ? '(실제 푸시)' : '(시험 실행 — --push 로 실제 반영)'}`);

    const originUrl = git(ROOT, 'remote', 'get-url', 'origin');
    if (originUrl.replace(/\.git$/, '').toLowerCase().endsWith(PUBLIC_REPO.toLowerCase())) {
        fail('origin 이 공개 저장소입니다. 비공개 개발 저장소에서 실행하세요.');
    }

    if (options.ref.startsWith('origin/')) git(ROOT, 'fetch', '-q', 'origin', options.ref.slice('origin/'.length));
    const sha = git(ROOT, 'rev-parse', '--verify', `${options.ref}^{commit}`);
    const shortSha = sha.slice(0, 7);
    const commitDate = git(ROOT, 'show', '-s', '--format=%cs', sha);
    console.log(`   원본: ${options.ref} = ${shortSha} (${commitDate})`);

    checkActionsDisabled();
    console.log('   공개 저장소 Actions: 꺼짐 ✅');

    const tmp = mkdtempSync(join(tmpdir(), 'public-sync-'));
    const repo = join(tmp, 'repo');
    try {
        git(tmp, 'clone', '-q', '--depth', '1', '--branch', PUBLIC_BRANCH, PUBLIC_URL, repo);
        const before = git(repo, 'rev-parse', '--short', 'HEAD');

        // 원본 커밋의 트리를 그대로 가져온다. 블롭을 그대로 쓰므로 줄바꿈 변환이 끼지 않는다.
        // 가져온 원본 커밋은 새 커밋에서 닿지 않으므로 푸시되지 않는다.
        git(repo, 'fetch', '-q', '--no-tags', '--depth', '1', pathToFileURL(ROOT).href, sha);
        git(repo, 'read-tree', '--reset', '-u', 'FETCH_HEAD');

        const files = run('git', ['ls-files', '-z'], repo).split('\0').filter(Boolean);
        const excluded = files
            .map((path) => ({ path, reason: excludeReason(path) }))
            .filter((item): item is { path: string; reason: string } => item.reason !== null);
        if (excluded.length > 0) {
            run('git', ['rm', '-q', '--pathspec-from-file=-', '--pathspec-file-nul'], repo, excluded.map((e) => e.path).join('\0'));
            console.log(`\n🚫 공개본에서 뺀 파일 ${excluded.length}개`);
            for (const { path, reason } of excluded) console.log(`   - ${path} (${reason})`);
        }

        const kept = new Set(files);
        excluded.forEach(({ path }) => kept.delete(path));
        if (!kept.has('LICENSE')) fail('LICENSE 가 없습니다. 라이선스 없는 공개는 하지 않습니다.');

        const findings: Finding[] = [];
        for (const path of kept) {
            const buffer = readFileSync(join(repo, path));
            if (isBinary(buffer)) continue;
            findings.push(...scanContent(path, buffer.toString('utf8')));
        }
        if (findings.length > 0) {
            console.error(`\n🛑 공개하면 안 되는 값으로 보이는 것 ${findings.length}건 — 동기화를 멈춥니다`);
            for (const f of findings) console.error(`   - ${f.path}:${f.line} ${f.kind} (${f.preview})`);
            fail('원본에서 값을 지우거나, 더미 값이면 scripts/lib/publicSync.ts 의 허용 목록에 추가하세요.');
        }
        console.log(`\n🔍 검사한 파일 ${kept.size}개 — 비밀키·주민번호·실제 전화번호 없음 ✅`);

        const changed = git(repo, 'diff', '--cached', '--name-status', 'HEAD');
        if (!changed) {
            console.log(`\n✅ 공개본(${before})이 이미 ${shortSha}와 같습니다. 바꿀 것이 없습니다.`);
            return;
        }
        console.log(`\n📝 바뀌는 파일 (${before} → ${shortSha})`);
        console.log(changed.split('\n').map((line) => `   ${line}`).join('\n'));

        git(
            repo,
            '-c', `user.name=${AUTHOR_NAME}`, '-c', `user.email=${AUTHOR_EMAIL}`,
            'commit', '-q', '-m', `sync: 비공개 저장소 ${shortSha} (${commitDate}) 반영`,
        );

        if (!options.push) {
            console.log('\nℹ️  시험 실행이라 푸시하지 않았습니다. 실제 반영: npm run sync:public -- --push');
            return;
        }
        git(repo, 'push', '-q', 'origin', `HEAD:${PUBLIC_BRANCH}`);
        console.log(`\n🚀 푸시 완료: https://github.com/${PUBLIC_REPO}/commit/${git(repo, 'rev-parse', 'HEAD')}`);
    } finally {
        if (options.keep) {
            console.log(`\n📁 임시 폴더를 남겼습니다: ${repo}`);
        } else {
            try {
                rmSync(tmp, { recursive: true, force: true, maxRetries: 3 });
            } catch {
                console.warn(`⚠️  임시 폴더를 지우지 못했습니다: ${tmp}`);
            }
        }
    }
}

try {
    main();
} catch (error) {
    const err = error as { stderr?: string; message?: string };
    const message = error instanceof SyncAbort ? error.message : err.stderr?.trim() || err.message || String(error);
    console.error(`\n❌ ${message}`);
    process.exit(1);
}
