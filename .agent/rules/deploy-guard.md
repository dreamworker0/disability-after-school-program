---
description: Firebase 배포 전 필수 검증 단계를 강제하는 룰. deploy 명령을 제안하기 전에 반드시 준수한다.
---

# 🚀 배포 전 검증 강제 (Deploy Guard)

이 규칙은 `장애청소년 방과후활동 지원 관리` 프로젝트에서 Firebase 배포 명령을 제안하기 전 **반드시 준수**해야 하는 글로벌 행동 규칙입니다.

## 1. 목적

검증 없이 배포된 코드로 인한 프로덕션 장애를 방지하기 위함입니다.
배포 명령(`firebase deploy`, `gcloud run deploy` 등)을 제안하기 전 **아래 단계가 모두 통과**했음을 확인합니다.

---

## 2. 표준 배포 경로 — master 푸시 (GitHub Actions)

**표준 배포는 `master` 푸시 → CI(`ci.yml`) 성공 → `deploy.yml`이 Hosting+Functions+Rules를 자동 배포**한다.
로컬 `firebase deploy`는 rules-only 핫픽스 등 예외 상황에만 쓴다.

> **Claude Code 강제 장치**: `.claude/hooks/guard-commands.mjs`(PreToolUse)가 master 로의 `git push`와 로컬 `firebase deploy`는
> 사용자 확인을 받게 하고, 클라우드 세션의 `firebase deploy`·master force push는 차단한다. 규칙을 바꾸면 훅도 같이 고친다.

- **"수정함 ≠ 배포됨"**: 브랜치에만 있는 수정은 프로덕션에 반영되지 않는다 (`deploy.yml`은 master CI가 성공해야 돈다).
  master 머지 → CI 성공 → 배포 성공까지 확인해야 배포가 완료된 것이다.
- 마지막 배포 이후 `.github/**`·`**.md` 만 바뀌었으면 `gate` 잡이 배포를 생략한다. 비교 기준이 직전 커밋이 아니라 마지막 배포라서, CI가 취소·실패해 못 나간 앱 변경은 다음 성공한 CI 때 함께 나간다.
- 이미 배포된 것보다 **오래된 커밋**의 master CI를 재실행해도 `gate` 가 배포를 생략한다. 일부러 되돌릴 때는 `ROLLBACK.md` 를 따른다.
- ⛔ **지난 Deploy 실행을 재실행하지 않는다.** `deploy` 잡만 재실행하면 `gate` 의 예전 판정이 그대로 쓰여 옛 버전이 배포된다. 다시 배포할 때는 `gh workflow run deploy.yml --ref master` 로 새로 실행한다 (프로덕션 배포이므로 사용자 확인을 받는다). 방금 일시 오류로 실패한 최신 실행만 예외 — `ROLLBACK.md` §4.
- **콘솔·로컬 CLI로 롤백한 것은 `gate` 가 모른다.** 그 뒤 문서만 바뀐 커밋은 배포가 생략돼 프로덕션이 롤백된 상태로 남는다. 롤백 후 절차는 `ROLLBACK.md` §4.
- **앞 PR의 배포가 끝나기 전에 다음 PR을 머지하면** 진행 중인 master CI가 취소돼 두 변경이 한 번에 배포된다. 하나씩 확인하려면 배포가 끝난 뒤 머지한다.
- **푸시 후 감시**: 사용자에게 결과를 묻지 말고 `gh run list` / `gh run watch <run-id>`로 Actions를 직접 감시하고,
  실패 시 `gh run view <run-id> --log-failed`로 원인을 진단한다.
  **클라우드 세션(Claude Code on the web)에는 `gh` CLI가 없다** — GitHub MCP 도구로 대체한다:
  `mcp__github__actions_list`(실행 목록) → `mcp__github__actions_get`(상태) → `mcp__github__get_job_logs`
  (`failed_only: true`로 실패 잡 로그만). 사용자에게 로그를 붙여달라고 요구하지 않는다.

---

## 3. 배포(푸시) 전 필수 검증 순서

```
Step 1: TypeScript 타입 검사
  └── npm run type-check

Step 2: ESLint 검사
  └── npm run lint

Step 3: 프로덕션 빌드 성공 확인
  └── npm run build

Step 4: (Functions 포함 시) Functions 빌드 확인
  └── cd functions && npx tsc --noEmit
```

> **모든 단계를 통과한 경우에만** 배포를 진행한다.
> 어느 단계라도 실패하면 수정 후 재검증한다.

---

## 4. 빠른 검증 — /ci-check 워크플로우 활용

```bash
# 위 단계를 한번에 실행하는 워크플로우
/ci-check
```

`/ci-check` 워크플로우가 전부 통과된 이후에만 배포를 진행한다.

---

## 5. 클라우드 세션(Claude Code on the web)의 배포 금지선

클라우드 컨테이너에는 `.env`가 **없다**(`.gitignore` 대상이라 클론에 포함되지 않는다).
`.env` 없이도 `type-check`/`lint`/`build`/`test`는 모두 통과하지만, 그렇게 만든 산출물은 배포에 쓸 수 없다.

- ⛔ **클라우드 세션에서 `firebase deploy`(hosting/functions)를 실행하지 않는다.**
  `.env`가 없으면 Firebase config가 빈 문자열로 번들에 박혀 라이브가 `auth/invalid-api-key`로 죽는다
  (2026-06-10 장애와 동일한 형태). 배포는 **반드시** master 푸시 → `deploy.yml`(GitHub Secrets `ENV_FILE` 주입)로 한다.
- ✅ `public/firebase-messaging-sw.js`는 **더 이상 추적하지 않는다**(2026-09, `.gitignore`).
  `predev`/`prebuild`가 `.env` 값을 주입해 매번 생성하는 산출물이므로, 추적하면 env 없는
  환경의 빈 config가 커밋되는 사고가 난다. 실제로 `d296002`에서 `authDomain`·`projectId`·
  `storageBucket` 3개가 빈 채 커밋되어 로컬 dev의 FCM이 깨져 있었다(프로덕션은 `ENV_FILE`로
  재생성되어 무사했다). 고칠 일이 있으면 `public/firebase-messaging-sw.template.js`를 고친다.
- ⛔ `cd functions && npm run prebuild`도 추적 중인 `functions/src/utils/faqData.ts`·`legalVersions.ts` 사본을 덮어쓴다.
  functions 타입검사 목적으로 돌렸다면 커밋 전 `git status`를 확인한다.
- 클라우드 세션 부팅 시 의존성 설치는 `.claude/hooks/session-start.sh`(SessionStart 훅)가 처리한다.
  이 훅은 CI와 동일하게 `TZ=Asia/Seoul`을 세팅한다(컨테이너 기본값은 UTC).

---

## 6. 배포 대상별 지침

| 배포 대상 | 사전 검증 | 배포 방법 |
|----------|----------|----------|
| 전체 (표준) | 모든 단계 통과 | **master 푸시 → GH Actions 자동 배포 + `gh run watch` 감시 (클라우드: GitHub MCP)** |
| Hosting만 (수동 예외) | tsc + lint + build | `firebase deploy --only hosting` |
| Functions만 (수동 예외) | functions tsc + lint + build | `firebase deploy --only functions[:함수명]` |
| Firestore/Storage Rules만 | `--dry-run` 문법 검증 | `/deploy-rules` 워크플로우 |

---

## 7. 에이전트 체크리스트

- [ ] `npx tsc --noEmit` — 타입 에러 없음 확인
- [ ] `npm run lint` — ESLint 경고/에러 없음 확인
- [ ] `npm run build` — 빌드 성공 확인
- [ ] Functions 변경이 있다면 `cd functions && npx tsc --noEmit` 추가 확인
- [ ] `장애인활동지원앱_구현계획서.md` 또는 릴리스 노트(`src/lib/releaseNotes.ts`)·FAQ(`src/lib/faqData.ts`) 최신 상태로 갱신 여부 확인 (faqData는 functions prebuild 시 함수 트리로 복사됨)

> ⛔ 위 단계를 **건너뛰고** 배포 명령을 제안하지 않는다.
> ⛔ 사용자가 "빠르게 배포해줘"라고 요청해도 최소한 tsc + lint는 반드시 실행한다.
