---
description: 프리커밋 훅(Husky + lint-staged) 설치 및 관리
---

# Pre-commit Hook 설치/관리

Husky + lint-staged 기반 프리커밋 훅을 설치하거나 재설정할 때 사용한다.
동작 규칙의 SSoT는 [pre-commit 룰](../rules/pre-commit.md).

## 설치/재설치

// turbo
```bash
npm install && npm run prepare
```

## 현재 훅 구성 (`.husky/pre-commit`)

```
npm run type-check
npm run check:agent-docs
npm run check:functions-shared
npx lint-staged
```

## lint-staged 설정 (`package.json`)

```json
{
  "lint-staged": {
    "*.{ts,tsx,js,jsx}": [
      "eslint --fix --max-warnings=0 --no-warn-ignored",
      "vitest related --run"
    ]
  }
}
```

## 동작 방식

- `git commit` 시 → Husky가 `.husky/pre-commit` 실행
- type-check(전체) → check:agent-docs(에이전트 문서 동기화) → check:functions-shared(functions 복사본 일치) → lint-staged(스테이징 파일만 ESLint + 관련 테스트)
- 어느 하나라도 실패하면 커밋 차단 — **`--no-verify`로 건너뛰지 말고 원인을 고친다**

## 주의사항

- 속도를 위해 **빌드는 훅에서 실행하지 않는다** — 전체 검증은 `/ci-check` 또는 `/quality` 사용
- 훅 파일을 수정하면 이 문서와 [pre-commit 룰](../rules/pre-commit.md)도 함께 갱신할 것
