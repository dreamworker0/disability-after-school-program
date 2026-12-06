---
name: sync-agents
description: AGENTS_SHARED.md·CLAUDE.md·.agent/ 간 정합성 점검 (check:agent-docs 스크립트 + 수동 항목)
---

# 에이전트 설정 동기화 점검 워크플로우

`AGENTS_SHARED.md`, `CLAUDE.md`, `.agent/agents.md`, 스킬 디렉터리 간의 정합성을 점검한다.

## 1. 자동 점검 — check:agent-docs (SSoT)

스킬 디렉터리 ↔ CLAUDE.md/AGENTS_SHARED.md 표 양방향 일치, SKILL.md 프론트매터,
문서 내 죽은 코드 파일 참조를 `scripts/check-agent-docs.ts`가 검사한다
(CI·프리커밋 훅에서도 자동 실행됨).

// turbo
```bash
npm run check:agent-docs
```

## 2. 수동 점검 — 스크립트가 못 잡는 의미적 정합성

- [ ] `AGENTS_SHARED.md` S1~S8 ↔ `.agent/agents.md` D1~D20 내용 모순 없음
- [ ] 기술 스택 표(AGENTS_SHARED §2)가 `package.json` 실제 버전과 일치
- [ ] 프리커밋 훅 설명(agents.md §3, rules/pre-commit.md)이 `.husky/pre-commit` 실제 내용과 일치
- [ ] [do-not-reintroduce](../rules/do-not-reintroduce.md) 목록이 최근 제거 결정을 반영
- [ ] 워크플로우가 참조하는 npm 스크립트가 `package.json`에 실재

## 3. 불일치 발견 시

- 공유 규칙 변경 → `AGENTS_SHARED.md`에 반영 후 양쪽(agents.md, CLAUDE.md) 갱신
- 스킬 추가/아카이브 → CLAUDE.md 표 갱신 (check:agent-docs가 강제)
- 상세 기준: [cross-agent-compat](../rules/cross-agent-compat.md)
