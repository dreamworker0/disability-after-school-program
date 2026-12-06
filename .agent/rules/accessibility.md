---
description: 장애청소년 방과후활동 지원 관리 앱 접근성(Accessibility) 가이드. 장애인 서비스 앱인 만큼 WCAG 2.1 AA 수준의 접근성을 유지한다.
---

# ♿ 접근성 (Accessibility) 가이드

이 문서는 **장애청소년 방과후활동 지원 관리 앱**의 웹 접근성 규칙이다.
장애인 서비스를 위한 앱이므로 접근성은 선택이 아닌 **필수**다.

---

## 1. 인터랙티브 요소 필수 속성

### 1.1 버튼
```tsx
// ✅ 텍스트가 있는 버튼 — aria-label 불필요
<button className="btn-primary">저장</button>

// ✅ 아이콘만 있는 버튼 — aria-label 필수
<button className="btn-icon btn-ghost" aria-label="메뉴 열기">
  <Menu className="w-5 h-5" />
</button>

// ❌ 아이콘 버튼에 aria-label 누락
<button className="btn-icon"><X className="w-5 h-5" /></button>
```

### 1.2 링크
```tsx
// ✅ 텍스트가 있는 링크
<a href="/settings">설정으로 이동</a>

// ✅ 아이콘 링크 — aria-label 필수
<a href="/notifications" aria-label="알림 목록">
  <Bell className="w-5 h-5" />
</a>
```

### 1.3 폼 요소
```tsx
// ✅ label과 연결
<label htmlFor="beneficiary-name">수급자 이름</label>
<input id="beneficiary-name" type="text" className="input" />

// ✅ label이 시각적으로 불필요한 경우 — aria-label 사용
<input type="search" aria-label="수급자 검색" className="input" />

// ❌ label 없이 input만 배치
<input type="text" className="input" />
```

id 는 하드코딩하지 말고 **`useId()`** 로 만든다 — 같은 컴포넌트가 한 화면에 두 번 뜨면(모달 중첩·목록) 중복 id 로 라벨이 엉뚱한 칸에 붙는다. Hook 이므로 early return(`if (!isOpen) return null`) **위**에서 호출한다.

```tsx
const fieldId = useId();
<label htmlFor={`${fieldId}-date`} className="label">적용 날짜</label>
<input id={`${fieldId}-date`} type="date" className="input" />
```

**라벨이 '하나의 컨트롤'이 아니라 묶음을 설명할 때** (토글 버튼 그룹·체크박스 목록·시작~종료 날짜 쌍·업로드 영역) `<label>` 을 쓰지 않는다 — 클릭해도 포커스가 갈 곳이 없다. 같은 클래스의 `<span id>` 로 바꾸고 묶음 컨테이너에 `role="group" aria-labelledby` 를 단다. 묶음 안 개별 입력은 `aria-label`(예: "시작일"/"종료일"), 배타 선택 토글은 `aria-pressed`.

```tsx
<span id={`${fieldId}-period`} className="label">결석 기간</span>
<div role="group" aria-labelledby={`${fieldId}-period`} className="flex gap-2">
  <input type="date" aria-label="시작일" … />
  <input type="date" aria-label="종료일" … />
</div>
```

---

## 2. 시맨틱 HTML

### 2.1 랜드마크
```tsx
<header>  {/* 상단 헤더 */}
<nav>     {/* 사이드바, 탭 바 */}
<main>    {/* 메인 콘텐츠 */}
<aside>   {/* 사이드 패널 */}
<footer>  {/* 하단 */}
```

### 2.2 헤딩 계층
- 페이지당 `<h1>` **1개**만 사용
- `<h1>` → `<h2>` → `<h3>` 순서 유지 (레벨 건너뛰기 금지)

### 2.3 리스트
- 반복되는 항목은 `<ul>` / `<ol>` + `<li>`로 구성
- 수급자 목록, 활동 기록 목록 등

---

## 3. 키보드 접근성

### 3.1 포커스 관리
```tsx
// ✅ 모달 열릴 때 포커스 이동
useEffect(() => {
  if (isOpen) {
    const firstInput = modalRef.current?.querySelector('input, button');
    (firstInput as HTMLElement)?.focus();
  }
}, [isOpen]);

// ✅ 모달 닫힐 때 트리거 버튼으로 포커스 복귀
```

### 3.2 포커스 트랩
- 모달, 드로어 열린 상태에서 Tab 키가 모달 외부로 나가지 않도록
- `tabIndex={-1}` + `onKeyDown` 처리 또는 라이브러리 활용

### 3.3 커스텀 컴포넌트
```tsx
// ✅ 클릭 가능한 div — role + tabIndex + onKeyDown
<div
  role="button"
  tabIndex={0}
  onClick={handleClick}
  onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') handleClick(); }}
  aria-label="수급자 선택"
>
  ...
</div>

// ❌ onClick만 있는 div
<div onClick={handleClick}>...</div>
```

---

## 4. 색상 & 대비

### 4.1 최소 대비비
- **텍스트**: 4.5:1 (WCAG AA)
- **큰 텍스트** (18px+ 또는 14px+ 굵게): 3:1
- **UI 컴포넌트** (보더, 아이콘): 3:1

### 4.2 색상만으로 정보 전달 금지
```tsx
// ✅ 색상 + 텍스트/아이콘으로 상태 표시
<span className="badge-success">✅ 승인</span>
<span className="badge-danger">❌ 반려</span>

// ❌ 색상만으로 상태 구분
<span className="text-green-600">●</span>
<span className="text-red-600">●</span>
```

---

## 5. 린트가 잡아주는 것 vs 직접 확인해야 하는 것

`eslint.config.js`에 **`jsx-a11y` flat recommended 프리셋이 활성**되어 있다 (`jsxA11y.flatConfigs.recommended` — js/jsx·ts/tsx 블록 모두). 단, 일부 규칙은 프로젝트 사정으로 조정되어 있으므로 "린트 통과 = 접근성 OK"가 아니다.

**린트가 자동으로 잡는 것** (recommended 프리셋 — `alt-text`, `anchor-is-valid`, `aria-props`, `role-has-required-aria-props` 등):
- 잘못된 `aria-*` 속성명·값, 이미지 `alt` 누락, 무효한 anchor 등

**경고(warn)로 완화된 것** — 빌드는 막지 않으므로 그냥 넘기지 말 것:
- `jsx-a11y/click-events-have-key-events` — 클릭 가능한 요소의 키보드 핸들러 누락
- `jsx-a11y/no-static-element-interactions` — `<div onClick>` 같은 비시맨틱 인터랙션

**error 로 강제하는 것** (2026-10 활성화 — 예외가 필요하면 사유를 단 `eslint-disable-next-line`):
- `jsx-a11y/interactive-supports-focus` — `role="button"` 등 인터랙티브 role 은 Tab 으로 닿아야 한다. `<span role="button">` 대신 `<button type="button">` 을 쓴다
- `jsx-a11y/no-noninteractive-element-interactions` — `role="dialog"`·`<li>` 등에 클릭/키 핸들러 금지. 모달 배경 클릭 닫기는 대화상자에 `stopPropagation` 을 다는 대신 **`ModalShell` 처럼 대화상자의 형제 버튼**으로 만든다 (대화상자에 `onKeyDown` stopPropagation 을 달면 document 의 ESC 리스너가 막힌다 — FeedbackForm 에서 실제로 ESC 가 먹지 않았다)
- `jsx-a11y/aria-role` (`ignoreNonDOM: true`) — DOM 요소의 role 만 검사. `<UserManual role="admin">` 같은 컴포넌트 prop 은 제외
- `jsx-a11y/label-has-associated-control` — `<label>` 은 컨트롤과 연결돼야 한다 (§1.3 패턴). 2026-10 기존 위반 83건(27파일)을 고친 뒤 활성화

**꺼져 있어(off) 반드시 직접 확인해야 하는 것**:
- `jsx-a11y/no-autofocus` — 모달·검색 드롭다운의 의도된 포커스 이동에만 쓴다. 페이지 진입 시 임의 autoFocus 는 금지

**린트로는 아예 검출 불가 — 항상 수동 확인**:
- 아이콘 전용 버튼의 `aria-label` (버튼에 자식이 있으면 린트는 통과함 — §1.1)
- 포커스 트랩·포커스 이동 (§3), 색상 대비비 (§4.1), 색상 단독 정보 전달 (§4.2), 헤딩 계층 (§2.2)

---

## 6. 에이전트 체크리스트

새 컴포넌트를 만들거나 UI를 수정할 때 (인터랙티브 요소의 접근성 속성은 [.agent/agents.md **D17**](../agents.md) 위반 사항):

- [ ] 아이콘 버튼에 `aria-label` 있는가?
- [ ] 폼 요소에 `label` 또는 `aria-label` 있는가?
- [ ] 클릭 가능한 `<div>`에 `role="button"` + `tabIndex={0}` + 키보드 핸들러 있는가?
- [ ] 모달에 포커스 트랩 있는가?
- [ ] 색상만으로 정보를 전달하고 있지 않은가?
- [ ] 헤딩 계층이 올바른가?
