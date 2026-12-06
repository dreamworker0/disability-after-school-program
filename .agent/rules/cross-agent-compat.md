---
description: Antigravity와 Claude Code 양쪽에서 작업할 때의 호환성 규칙. 두 에이전트가 같은 코드베이스를 수정할 때 충돌을 방지한다.
---

# 🔄 크로스-에이전트 호환성 가이드

이 프로젝트는 **Antigravity**와 **Claude Code** 두 에이전트가 번갈아 작업한다.
한쪽이 만든 코드가 다른 쪽의 규칙과 충돌하지 않도록 아래 규칙을 따른다.

---

## 1. 규칙 참조 우선순위

```
1. AGENTS_SHARED.md      ← 양쪽 공통 (SSoT)
2. AI_RULES.md            ← 안전 규칙 (SSoT)
3. .agent/agents.md       ← Antigravity 전용 헌법
4. CLAUDE.md              ← Claude Code 전용 가이드
5. .agent/rules/*         ← 상세 규칙
6. .agent/skills/*        ← 패턴 가이드
```

- **충돌 시**: 상위 번호가 우선
- **새 규칙 추가 시**: 양쪽에 적용해야 하면 `AGENTS_SHARED.md`에, 한쪽 전용이면 해당 설정 파일에

---

## 2. 파일 수정 후 동기화 체크리스트

**자동 강제**: 스킬 디렉터리 ↔ CLAUDE.md/AGENTS_SHARED.md 표 정합성과 문서 내 죽은 파일 참조는
`npm run check:agent-docs`(scripts/check-agent-docs.ts)가 **CI와 프리커밋 훅에서 자동 검사**한다.
아래 표는 스크립트가 못 잡는 의미적 정합성(규칙 내용의 모순 등)을 수동 확인하는 기준이다.

에이전트가 아래 파일을 수정한 경우, 반대쪽도 업데이트가 필요한지 확인:

| 수정된 파일 | 확인 대상 | 확인 방법 |
|------------|----------|----------|
| `.agent/agents.md` | `AGENTS_SHARED.md`, `CLAUDE.md` | Don'ts 항목 일치 여부 |
| `CLAUDE.md` | `.agent/agents.md` | 기술 스택, 패턴 정보 일치 |
| `.agent/skills/` (추가/삭제/description 변경) | `CLAUDE.md` 스킬 매핑 테이블, `.claude/skills/` 래퍼 | `/sync-agents` 워크플로우 실행 + `npm run check:agent-docs -- --fix` |
| `AI_RULES.md` | `.agent/rules/error-handling.md` §5 | 참조 링크 유효성 |
| `AGENTS_SHARED.md` | 양쪽 모두 | 공유 규칙 변경은 양쪽 에이전트에 영향 |

---

## 3. 스킬 호환 포맷

`.agent/skills/` 디렉토리의 스킬은 Antigravity가 자동 탐색한다.
Claude Code는 `.claude/skills/`만 자동 탐색하므로, 스킬마다 원본 경로를 안내하는 **자동 생성 래퍼**
(`.claude/skills/<name>/SKILL.md`, 이름·설명만 복사)를 둔다. 원본은 `.agent/skills/` 하나뿐이고 래퍼는
`npm run check:agent-docs -- --fix`로 재생성한다 — 어긋나면 pre-commit·CI의 `check:agent-docs`가 실패한다.
`CLAUDE.md` 매핑 테이블도 그대로 유지한다.

### SKILL.md 작성 시 호환 팁

```markdown
---
name: skill-name
description: 한 줄 설명 (양쪽 에이전트가 읽을 수 있도록)
---

# 스킬 제목

## 언제 사용하는가?
← 에이전트가 이 스킬을 읽어야 하는 조건을 명확히 기술

## 절차
1. ...
2. ...

## 체크리스트
- [ ] ...
```

---

## 4. 메모리/Knowledge 관리

| 영역 | Antigravity | Claude Code |
|------|:-:|:-:|
| 프로젝트 학습 | Knowledge Items (`~/.gemini/antigravity-ide/knowledge/`) | `~/.claude/projects/.../memory/` |
| 대화 기록 | `brain/{conversation-id}/` | `~/.claude/projects/.../sessions/` |
| 규칙 | `.agent/rules/` | `CLAUDE.md` + `AI_RULES.md` |

### 중요한 학습이 생겼을 때
1. **일시적 학습** (버그 수정 방법 등) → 해당 에이전트의 메모리에만 저장
2. **영구적 규칙** (패턴 변경, 신규 제약 등) → `.agent/rules/`에 반영 + `AGENTS_SHARED.md` 갱신
3. **스킬 수준의 가이드** → `.agent/skills/`에 추가 + `CLAUDE.md` 매핑 테이블 갱신

---

## 5. 충돌 방지

### 5.1 동시 작업 금지
- Antigravity와 Claude Code가 **같은 파일을 동시에 수정하지 않는다**
- 한쪽에서 작업 중이면 다른 쪽은 해당 파일을 수정하지 않는다

### 5.2 커밋 메시지 구분
```
feat: [AG] 컴포넌트 추가     ← Antigravity 작업
feat: [CC] 훅 리팩토링       ← Claude Code 작업
```
> 에이전트 구분 태그는 **선택 사항**이다. 사용 여부는 사용자 판단에 따른다.
