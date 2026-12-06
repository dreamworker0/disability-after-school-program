# Git 훅 (Husky)

Git 커밋·푸시 전에 자동으로 실행되는 검증 게이트. `Husky` + `lint-staged` + `commitlint`로 구현하며, `.husky/`에는 훅이 **3개** 있다: `pre-commit`, `commit-msg`, `pre-push`.

## 1. pre-commit — 검증 범위 (`.husky/pre-commit` 실제 내용 기준)

```
커밋 시도
   │
   ▼
1. npm run type-check        ← tsc --noEmit (전체 프론트엔드)
2. npm run check:agent-docs  ← 에이전트 문서/스킬 동기화 검사 (scripts/check-agent-docs.ts)
3. npm run check:functions-shared ← functions 복사본(faqData 등)이 src 정본과 같은지 (functions/scripts/sync-shared.mjs --check)
4. npx lint-staged           ← 스테이징된 *.{ts,tsx,js,jsx}만:
      ├── eslint --fix --max-warnings=0 --no-warn-ignored
      └── vitest related --run  (변경 파일 관련 테스트만)
```

> 빌드(`npm run build`)는 속도를 위해 훅에서 실행하지 않는다 — CI(`ci.yml`)와 배포 전 검증에서 수행.
> CI의 `paths-ignore`가 `.md` 전용 PR을 건너뛰므로, 문서 드리프트는 훅의 `check:agent-docs`가 로컬에서 잡는다.

## 2. commit-msg / pre-push (`.husky/` 실제 내용 기준)

| 훅 | 실행 내용 | 의미 |
|----|----------|------|
| `commit-msg` | `npx --no -- commitlint --edit "$1"` | 커밋 메시지를 Conventional Commits 형식으로 강제 (`commitlint.config.js` — `@commitlint/config-conventional`). `feat(scope): ...`, `fix: ...` 등 |
| `pre-push` | `npm run type-check` → `npm run build` → `npm run audit` | 커밋에서 생략한 **전체 빌드**를 푸시 전에 수행 + 커스텀 audit 스크립트(Critical·**High** 또는 감사 실패 시 실패 — 비상 우회는 OPERATIONS.md §5.3). 실패 시 푸시 중단 |

> pre-push의 빌드가 마지막 로컬 방어선이다 — **master 푸시 = 프로덕션 배포**(`deploy.yml`)이므로 pre-push 실패를 우회하지 않는다.
> Claude Code 세션에서는 `.claude/hooks/guard-commands.mjs`(PreToolUse)가 `git commit/push --no-verify`를 차단한다.

## 3. `/git` 워크플로우와의 관계

| 검증 | 프리커밋 훅 | `/git` 워크플로우 |
|------|------------|-------------------|
| ESLint | ✅ 스테이징 파일만 | ✅ 전체 프로젝트 |
| TypeScript | ✅ 전체 type-check | ✅ (동일) |
| 관련 테스트 | ✅ `vitest related` | — |
| Build | ❌ (속도 위해 생략) | ✅ 전체 빌드 |
| Push | ❌ | ✅ |

## 3. 설치 상태

- **Husky**: `.husky/pre-commit` 파일로 관리 (`npm run prepare`로 재설치)
- **lint-staged**: `package.json`의 `lint-staged` 설정으로 관리
- **설치/재설치**: `/pre-commit` 워크플로우 참고
- `--no-verify`로 훅을 건너뛰지 않는다 (훅 실패 시 원인을 고친다)
