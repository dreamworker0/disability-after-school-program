#!/usr/bin/env node
// PreToolUse 가드 (Bash/PowerShell) — 문서로만 있던 배포·우회 금지 규칙을 실제로 강제한다.
//
//  - git commit/push --no-verify        → deny   (pre-commit/pre-push 가 마지막 로컬 방어선 — pre-commit.md)
//  - master 로의 git push               → ask    (master 푸시 = 프로덕션 배포 — deploy-guard.md)
//  - git push --force / -f              → ask    (master 대상이면 deny)
//  - firebase deploy                    → ask    (클라우드 세션이면 deny — deploy-guard.md §5)
//
// 규칙에 걸리지 않으면 아무것도 출력하지 않고 종료(0) → 평소 권한 흐름 그대로.
// 윈도우 로컬에서도 돌도록 bash 대신 node 로 작성했다.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const PROD_BRANCH = 'master';

function readStdin() {
  try {
    return JSON.parse(readFileSync(0, 'utf8'));
  } catch {
    return null;
  }
}

/** 명령을 &&, ||, ;, |, 줄바꿈 기준으로 나눈 뒤 앞쪽 환경변수 대입(FOO=bar)을 걷어낸다. */
function segments(command) {
  return command
    .split(/&&|\|\||;|\||\r?\n/)
    .map(s => s.trim().replace(/^(?:[A-Za-z_][A-Za-z0-9_]*=\S*\s+)+/, ''))
    .filter(Boolean);
}

/** `git -c k=v -C dir push ...` 처럼 전역 옵션이 끼어 있어도 서브커맨드를 찾는다. */
function gitSubcommand(tokens) {
  if (!/(^|[\\/])git(\.exe)?$/.test(tokens[0] ?? '')) return null;
  for (let i = 1; i < tokens.length; i++) {
    const t = tokens[i];
    if (t === '-c' || t === '-C') { i++; continue; }
    if (t.startsWith('-')) continue;
    return { sub: t, args: tokens.slice(i + 1) };
  }
  return null;
}

function currentBranch(cwd) {
  try {
    return execFileSync('git', ['rev-parse', '--abbrev-ref', 'HEAD'], {
      cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 3000,
    }).trim();
  } catch {
    return '';
  }
}

/** push 인자에서 대상 브랜치가 master 인지 판정. refspec 이 없으면 현재 브랜치를 본다. */
function pushTargetsProd(args, cwd) {
  const positional = args.filter(a => !a.startsWith('-'));
  const refspecs = positional.slice(1); // 첫 번째는 remote
  if (refspecs.length === 0) return currentBranch(cwd) === PROD_BRANCH;
  return refspecs.some(r => {
    const dst = r.replace(/^\+/, '').split(':').pop();
    return dst === PROD_BRANCH || dst === `refs/heads/${PROD_BRANCH}` ||
      (dst === 'HEAD' && currentBranch(cwd) === PROD_BRANCH);
  });
}

function decide(command, cwd) {
  const isRemote = process.env.CLAUDE_CODE_REMOTE === 'true';
  let ask = null;
  for (const seg of segments(command)) {
    const tokens = seg.split(/\s+/);
    const git = gitSubcommand(tokens);

    if (git && (git.sub === 'commit' || git.sub === 'push') &&
        git.args.some(a => a === '--no-verify' || (git.sub === 'commit' && a === '-n'))) {
      return { decision: 'deny', reason: `git ${git.sub} --no-verify 는 금지입니다. 훅(type-check·lint·build)이 실패하면 원인을 고치세요 (.agent/rules/pre-commit.md).` };
    }

    if (git && git.sub === 'push') {
      const force = git.args.some(a => a === '--force' || a === '-f' || a.startsWith('--force-with-lease') || /^\+/.test(a));
      const toProd = pushTargetsProd(git.args, cwd);
      if (force && toProd) {
        return { decision: 'deny', reason: `${PROD_BRANCH} 로의 force push 는 금지입니다 (프로덕션 배포 브랜치).` };
      }
      if (toProd) ask ??= `${PROD_BRANCH} 로 push 하면 deploy.yml 이 프로덕션 배포를 실행합니다. 브랜치+PR 경로가 아닌 직접 푸시가 맞는지 확인하세요 (.agent/rules/deploy-guard.md).`;
      else if (force) ask ??= 'force push 는 원격 기록을 덮어씁니다. 의도한 것인지 확인하세요.';
    }

    if (/(^|[\\/\s])firebase(-tools)?(\.cmd)?\s+(.*\s)?deploy\b/.test(seg)) {
      if (isRemote) {
        return { decision: 'deny', reason: '클라우드 세션에서는 firebase deploy 를 실행하지 않습니다 (.env 없음 — deploy-guard.md §5). master 푸시 → deploy.yml 로 배포하세요.' };
      }
      ask ??= '로컬 firebase deploy 는 rules 핫픽스 등 예외 상황에만 씁니다. 표준 배포는 master 푸시 → deploy.yml 입니다 (deploy-guard.md).';
    }
  }
  return ask ? { decision: 'ask', reason: ask } : null;
}

const input = readStdin();
const command = input?.tool_input?.command;
if (typeof command === 'string') {
  const result = decide(command, input.cwd || process.cwd());
  if (result) {
    process.stdout.write(JSON.stringify({
      hookSpecificOutput: {
        hookEventName: 'PreToolUse',
        permissionDecision: result.decision,
        permissionDecisionReason: `[guard-commands] ${result.reason}`,
      },
    }));
  }
}
process.exit(0);
