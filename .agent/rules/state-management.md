---
description: Zustand v5 기반 상태 관리 코딩 가이드. 프론트엔드 전역 상태 스토어를 신설하거나 수정할 때 반드시 준수한다.
---

# 🧠 Zustand v5 상태 관리 가이드

이 문서는 **장애청소년 방과후활동 지원 관리 앱**에서 `zustand` (`^5.0.12`)를 활용하여 전역 상태를 설계하고 코딩할 때 지켜야 할 규칙이다.

---

## 1. Zustand v5 기본 원칙

React 19 및 PWA 환경에서 예측 가능하고 신속하게 반응하는 상태 관리를 위해 아래의 표준 구조를 준수한다.

### 1.1 `create` API 사용 규칙
- Zustand v5에서는 `create`를 직접 import하여 사용하며, selector를 생략할 경우 불필요한 리렌더링이 발생하므로 반드시 개별 필드 단위 선택(selection) 또는 `useShallow`를 조합한다.

```typescript
// ✅ 권장: 개별 필드 선택 또는 useShallow 사용
import { create } from 'zustand';

interface UIStore {
  sidebarOpen: boolean;
  theme: 'light' | 'dark';
  toggleSidebar: () => void;
}

export const useUIStore = create<UIStore>((set) => ({
  sidebarOpen: false,
  theme: 'light',
  toggleSidebar: () => set((state) => ({ sidebarOpen: !state.sidebarOpen })),
}));
```

---

## 2. 렌더링 최적화 규칙 (리렌더링 최소화)

Zustand는 컴포넌트가 스토어의 변경된 필드에만 반응하도록 정밀 제어할 수 있다.

### 2.1 Selector 패턴 의무화
- **절대 금지**: 스토어 객체 전체를 직접 구조 분해 할당하여 쓰는 행위.
```typescript
// ❌ 절대 금지 (스토어 내 어떤 값만 바뀌어도 이 컴포넌트가 리렌더링됨)
const { sidebarOpen, theme } = useUIStore();

// ✅ 권장 (개별 selector 분리)
const sidebarOpen = useUIStore((state) => state.sidebarOpen);
const theme = useUIStore((state) => state.theme);
```

### 2.2 `useShallow` 적극 활용
- 여러 상태 값을 배열이나 객체 형태로 한 번에 구독할 때는 반드시 `zustand/react/shallow`에서 제공하는 `useShallow`를 사용한다.
```typescript
import { useShallow } from 'zustand/react/shallow';

// ✅ 권장 (두 필드가 얕은 비교로 실질적으로 달라졌을 때만 리렌더링)
const { sidebarOpen, theme } = useUIStore(
  useShallow((state) => ({
    sidebarOpen: state.sidebarOpen,
    theme: state.theme,
  }))
);
```

---

## 3. 로컬 저장(localStorage / persist) 규칙

전역 UI 상태 중 새로고침 후에도 유지할 값(테마, 글자 크기 등)만 로컬에 저장한다.

> ⛔ **오프라인 쓰기 큐(`offlineRecords` 배열 같은 형태)를 persist 스토어로 만들지 않는다** — [do-not-reintroduce **R9**](do-not-reintroduce.md). 도메인 데이터 오프라인 지원은 Firestore 네이티브 퍼시스턴스가 담당한다.

### 3.1 현재 코드베이스의 실제 패턴 — 수동 localStorage

현재 `src/store/`의 실제 스토어(`useThemeStore`, `useFontSizeStore`)는 `persist` 미들웨어 없이 **초기값 함수 + setter에서 수동 `localStorage` 저장** 방식을 쓴다. 단순 스칼라 값에는 이 패턴을 따라간다:

```typescript
// ✅ 실제 코드: src/store/useThemeStore.ts (요약)
const STORAGE_KEY = 'theme-preference';

const getInitialTheme = (): Theme => {
    if (typeof window === 'undefined') return 'light';
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored === 'dark' || stored === 'light') return stored as Theme;
    return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
};

export const useThemeStore = create<ThemeState>((set) => ({
    theme: getInitialTheme(),
    setTheme: (theme) => {
        localStorage.setItem(STORAGE_KEY, theme);
        set({ theme });
    },
}));
```

### 3.2 `persist` 미들웨어를 쓴다면 — version + migrate 필수

객체 형태의 UI 상태를 저장해야 해서 `persist`를 도입할 경우(현재 사용처 없음), 스키마 변경 시 클라이언트 크래시를 막기 위해 반드시 **`version`**과 **`migrate`**를 포함한다:

```typescript
import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';

interface UIPrefsStore {
  compactMode: boolean;
  setCompactMode: (v: boolean) => void;
}

export const useUIPrefsStore = create<UIPrefsStore>()(
  persist(
    (set) => ({
      compactMode: false,
      setCompactMode: (v) => set({ compactMode: v }),
    }),
    {
      name: 'ui-prefs',                              // 고유 Key
      storage: createJSONStorage(() => localStorage),
      version: 1,                                    // 스키마 변경 시 올림
      migrate: (persisted, version) => {
        // 구버전 데이터 → 현재 스키마로 변환 (필드 추가/이름 변경 대응)
        return persisted as UIPrefsStore;
      },
    }
  )
);
```

---

## 4. Firebase 실시간 구독 — 스토어가 아니라 훅에서

> ⚠️ **도메인 데이터의 `onSnapshot` 구독은 Zustand 스토어에 넣지 않는다.** 이 프로젝트의 원칙은 "Zustand = 전역 UI 상태만, 도메인 데이터는 훅 + Firestore" ([AGENTS_SHARED §2](../../AGENTS_SHARED.md))다. 실시간 구독은 `hooks/firestore/`의 훅(`useActivityRecords` 등)에서 `useEffect` + cleanup으로 관리한다:

```typescript
// ✅ 원칙: 훅에서 구독하고 cleanup에서 해제
useEffect(() => {
    const unsubscribe = subscribeActivityRecordsByMonth(orgId, yearMonth, setRecords);
    return () => unsubscribe();
}, [orgId, yearMonth]);
```

**예외적으로** 스토어 안에서 구독해야 하는 특별한 사정이 있다면(React 트리 밖에서 수명 관리가 필요한 경우 등), 반드시 `unsubscribeFn`을 상태로 보관하고 재구독 전·정리 시점에 해제하는 장치를 갖춘다. 이때도 도메인 데이터 캐싱 목적이라면 스토어가 아니라 `lib/localCache.ts`·`lib/monthCache.ts` 같은 기존 캐시 레이어를 먼저 검토한다.

---

## 5. 에이전트 체크리스트

1. **상태 설계 단계**: 새로운 전역 상태가 필요한 경우 무작정 React Context를 파지 말고, Zustand 스토어를 구성하여 역할과 렌더링 영향을 최소화하는 방향으로 설계합니다.
2. **Selector 감사**: 프론트엔드 UI 컴포넌트를 작성할 때, `const state = useStore()` 와 같이 스토어 자체를 직접 바인딩한 부분이 있는지 점검하고, 개별 selector 및 `useShallow`로 치환하도록 제안하세요.
3. **Persist 미들웨어 관리**: `persist`를 쓸 때 `version` 관리가 누락되었는지 확인하고, 마이그레이션 전략을 물어보세요.
4. **구독 해제**: 실시간 Firebase 연동 훅이나 스토어가 언마운트되거나 파라미터가 바뀔 때 `unsubscribe`가 철저히 이루어지는지 소스 코드를 감사하세요.
