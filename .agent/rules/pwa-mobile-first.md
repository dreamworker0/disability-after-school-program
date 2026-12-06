# PWA & 모바일 우선 (Mobile-First) 개발 원칙

활동지원사는 현장·이동 중에 스마트폰으로 활동 기록을 작성한다 — 직원(employee) 화면은 모바일이 기본이다. UI 수정·신규 기능 추가 시 아래의 **검증 가능한 규칙**을 지킨다. (접근성 일반 규칙은 [accessibility.md](accessibility.md) — 이 문서는 모바일/PWA 고유 규칙만 다룬다.)

### 1. 모바일 뷰 우선 (Mobile Layout First)
- **무접두 Tailwind 클래스 = 모바일 기준**으로 작성하고, 큰 화면은 브레이크포인트 접두사로 확장한다. 이 코드베이스의 주력 브레이크포인트는 `sm:`(640px)과 `lg:`(1024px)이다 (`md:`는 거의 쓰지 않음).
- 직원 화면 콘텐츠 최대 폭은 `max-w-lg mx-auto`, 관리자 화면은 `max-w-4xl mx-auto` (레이아웃 상세는 [design-system.md §4](design-system.md)).
- 작은 화면에서 텍스트가 잘리지 않도록 최소 패딩(`p-2`~`p-4`)을 유지한다.

### 2. 터치 타겟 (Touch Targets) — 최소 48px
- 버튼(`button`), 링크(`a`), 입력창(`input`, `select`)의 **최소 높이/폭은 48px** — `min-h-[48px]`, `h-12`, 또는 패딩으로 확보한다 (.agent/agents.md **D16**).
- 회귀 테스트가 존재한다: `src/__tests__/components/TodayDashboardTouchTarget.test.tsx` — 직원 대시보드 버튼의 48px 클래스 포함 여부를 검사한다. 모바일 화면에 새 대화형 요소를 추가하면 같은 방식의 검증을 고려할 것.

### 3. Safe Area (노치·하단 제스처 바)
- `index.html`의 viewport는 `viewport-fit=cover` — 노치/하단 제스처 영역까지 화면이 확장되므로, `fixed bottom-0` 요소(하단 탭 바, 플로팅 버튼)에는 반드시 safe-area 패딩을 준다.
- 유틸리티 클래스는 `safe-top` / `safe-bottom` (`src/index.css`의 `@layer utilities` — `env(safe-area-inset-*)` 기반). ⚠️ `pb-safe` 같은 클래스는 이 프로젝트에 **없다**.

### 4. 모바일 입력 규칙
- iOS 자동 줌 방지: `input`/`select`/`textarea`는 `font-size: 16px` 고정 — `src/index.css`에 전역 규칙이 이미 있으므로 이를 깨는 더 작은 폰트 지정을 인라인으로 넣지 않는다.
- 현장 입력(활동 시간, 수급자 선택, 프로그램 등)은 타이핑 대신 드롭다운·칩(Chip) 버튼·일일 템플릿 자동 입력을 우선한다.

### 5. PWA 제약
- 서비스워커 설정은 빌드 시 `scripts/generate-sw-config.ts`가 생성한다 — SW 캐싱 동작을 바꿀 때는 이 스크립트를 수정한다. `includeAssets` 재도입 금지·빌드 후처리 플러그인 추가 시 `dist/sw.js` 중복 리비전 검사 ([do-not-reintroduce **R2**](do-not-reintroduce.md)).
- 오프라인 쓰기 큐를 자체 구현하지 않는다 (**R9**) — Firestore 네이티브 오프라인 퍼시스턴스 + `useRetry` + `OfflineBanner`로 처리한다.
- 브라우저 팝업(새 탭·`window.open`) 대신 모달/바텀시트 인터페이스를 사용한다.
