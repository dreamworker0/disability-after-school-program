---
description: Git 변경 검토 → 스테이징 → 커밋 → 푸시를 안전하게 실행
---

# Git 커밋·푸시 워크플로우

> 프리커밋 훅이 type-check + check:agent-docs + lint-staged(ESLint·관련 테스트)를 자동 실행한다.
> 여기서는 빌드 검증과 변경 검토를 추가로 수행한다.

1. 변경 내용 검토 (무엇이 커밋되는지 반드시 확인 — 의도치 않은 파일 방지):
// turbo
```bash
git status --short
```
// turbo
```bash
git diff --stat
```

2. 전체 빌드 검증 (로직 변경이 포함된 경우):
// turbo
```bash
npm run build
```

3. 의도한 파일만 스테이징 (`git add .` 전에 1번의 목록을 확인했는가?):
```bash
git add <파일/디렉터리>   # 전체가 의도된 경우에만 git add -A
```

4. 커밋 (메시지는 변경 내용 기반 한글, conventional commits 접두사):
```bash
git commit -m "feat: 변경 사항 요약"
```

5. 푸시:
```bash
git push
```

> ⚠️ **master 푸시는 곧 프로덕션 배포다** (`deploy.yml` 자동 배포, 문서 전용 커밋 제외).
> 푸시 후 `/deploy-gh-actions` 워크플로우로 Actions를 감시한다.
