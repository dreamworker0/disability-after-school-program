---
name: deploy
description: 배포 파이프라인 — 표준은 master 푸시(GitHub Actions 자동 배포), 예외 시 수동 firebase deploy
---

# 통합 배포 (Deploy) 워크플로우

> 선행 규칙: [deploy-guard](../rules/deploy-guard.md) — 검증 없이 배포하지 않는다.

## 표준 경로: master 푸시 → GitHub Actions 자동 배포

`.github/workflows/deploy.yml`이 master push 시 Hosting + Functions + Rules를 전체 배포한다.
**브랜치에만 있는 수정은 프로덕션에 반영되지 않는다** ("수정함 ≠ 배포됨").

1. 배포 전 검증 (deploy-guard 순서):
// turbo
```bash
npm run type-check
```
// turbo
```bash
npm run lint
```
// turbo
```bash
npm run build
```

2. master에 머지/푸시 (PR 머지 권장):
```bash
git push origin master
```

3. Actions 감시 — 사용자에게 결과를 묻지 말고 직접 확인:
// turbo
```bash
gh run list --limit 3
```
```bash
gh run watch <run-id>
# 실패 시: gh run view <run-id> --log-failed
```

## 예외 경로: 수동 부분 배포

| 대상 | 명령 |
|------|------|
| Hosting만 | `npm run build` 후 `npx firebase deploy --only hosting` |
| Functions만 | `cd functions && npm run build` 후 `npx firebase deploy --only functions[:함수명]` |
| Rules만 | `/deploy-rules` 워크플로우 (dry-run 포함) |

## 배포 후

- 문서 갱신: 업데이트 소식(`src/lib/releaseNotes.ts`)·FAQ(`src/lib/faqData.ts`), `장애인활동지원앱_구현계획서.md` 히스토리.
- 문제 발생 시 → `/rollback` 워크플로우, `ROLLBACK.md`.
