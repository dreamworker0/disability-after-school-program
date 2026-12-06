---
name: zustand-store-optimization
description: "Zustand v5 스토어 작성·렌더링 성능 최적화(useShallow·개별 셀렉터·persist 버전관리) 패턴. 전역 UI 상태를 추가하거나 불필요한 리렌더 병목을 해결할 때 참고."
---

# 🚀 Zustand v5 상태 관리 및 성능 최적화 패턴 (zustand-store-optimization)

이 가이드는 Zustand v5 (`^5.0.12`)를 **React 19** + PWA 환경에서 사용할 때의 코딩 패턴을 담고 있습니다.

**대전제 — Zustand는 전역 UI 상태 전용이다.** 이 프로젝트의 실제 스토어는 `src/store/`에 있고 전부 UI 상태다: `useThemeStore`, `useToastStore`, `useConfirmStore`, `useFontSizeStore`. 도메인 데이터(활동기록·이용자·계획 등)는 커스텀 훅 + `src/lib/firestore/`가 담당한다 (§2 참고).

---

## 1. 렌더링 병목 해결 패턴 (useShallow)

Zustand에서 여러 필드를 동시에 다룰 때, 얕은 비교(`shallow comparison`)를 통해 불필요한 컴포넌트 리렌더링을 차단합니다.

### 1.1 개별 selector VS useShallow 비교

#### 비효율적인 방식 (리렌더링 폭탄 — ESLint/리뷰에서 금지)
```tsx
// ❌ 스토어 내의 다른 값이 바뀌어도 이 컴포넌트가 다시 렌더링됩니다.
const { sidebarOpen, theme } = useUIStore();
```

#### 고성능 개선 방식 (useShallow)
```tsx
import { useShallow } from 'zustand/react/shallow';
import { useUIStore } from '../store/useUIStore'; // 예시 — 실제 스토어는 src/store/ 참고

export default function SidebarContainer() {
  // ✅ useShallow는 sidebarOpen과 theme의 실제 값이 이전과 다를 때만 리렌더링을 유발합니다.
  const { sidebarOpen, theme } = useUIStore(
    useShallow((state) => ({
      sidebarOpen: state.sidebarOpen,
      theme: state.theme,
    }))
  );

  return (
    <aside className={`sidebar ${sidebarOpen ? 'open' : 'closed'} ${theme}`}>
      {/* 컴포넌트 컨텐츠 */}
    </aside>
  );
}
```

단일 필드만 쓴다면 개별 selector가 더 단순하다: `const theme = useUIStore((s) => s.theme);`

---

## 2. ⛔ 안티패턴 — 도메인 데이터·Firestore 구독을 스토어에 넣지 마라

과거 이 스킬은 `activityRecords` + `onSnapshot` 구독을 Zustand 스토어에 담는 예제를 실었다. **그렇게 하지 마라.** 프로젝트 원칙(CLAUDE.md "State management")상 Zustand는 테마·토스트·모달 같은 **전역 UI 상태만** 담고, 도메인 데이터는 **커스텀 훅 + `src/lib/firestore/` CRUD 함수**로 흐른다.

```typescript
// ❌ 금지 — 도메인 데이터 + onSnapshot 구독을 스토어에 보관
export const useActivityRecordStore = create<...>((set, get) => ({
  records: [],
  activeUnsubscribe: null,
  subscribeToRecords: (orgId) => { /* onSnapshot을 set으로 바인딩 */ },
  // ...
}));
```

이 구조가 금지인 이유:

- 구독 수명(subscribe/unsubscribe 순서·중복·orgId 전환 레이싱)을 스토어가 수동 관리해야 해서 누수·레이싱의 온상이 된다. React의 `useEffect` cleanup이 이미 이 문제를 구조적으로 해결한다.
- 화면을 떠나도 데이터·리스너가 전역에 남아 메모리와 Firestore read를 낭비한다.
- 도메인 페칭이 `src/lib/firestore/`의 캐시·무효화 계층(localCache 등)을 우회하게 된다.

### ✅ 올바른 대안 — 커스텀 훅 + onSnapshot + cleanup

```typescript
import { useState, useEffect } from 'react';
import { onSnapshot, collection, query, where } from 'firebase/firestore';
import { db } from '../lib/firebase';

export function useActivityRecords(orgId: string | undefined) {
  const [records, setRecords] = useState<Record<string, unknown>[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!orgId) return;
    setLoading(true);

    // ⚠️ activityRecords 의 org 필드명은 'orgId' ('organizationId' 아님)
    const q = query(collection(db, 'activityRecords'), where('orgId', '==', orgId));

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        setRecords(snapshot.docs.map((d) => ({ id: d.id, ...d.data() })));
        setLoading(false);
      },
      (err) => {
        console.error('Firestore 구독 에러:', err);
        setLoading(false);
      }
    );

    // orgId 변경·언마운트 시 React가 자동으로 이전 구독을 정리 → 레이싱 원천 차단
    return () => unsubscribe();
  }, [orgId]);

  return { records, loading };
}
```

일회성 조회라면 `onSnapshot` 대신 `src/lib/firestore/`의 도메인 CRUD 함수를 호출한다 (컴포넌트/훅에서 직접 쿼리 조립 금지 — [add-hook](../add-hook/SKILL.md) 참고).

---

## 3. PWA를 위한 Persist 미들웨어 직렬화 커스텀 및 예외 제어

PWA에서 Zustand 상태를 localStorage/indexedDB 등에 저장할 때, `Zod` 등의 스키마 검증과 결합하여 캐시 오염으로 인한 앱 크래시를 원천 차단하는 마이그레이션 패턴입니다.

### 3.1 Zod 검증 기반의 Persist 구조

```typescript
import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import { z } from 'zod';

// 수급자 로컬 즐겨찾기 스키마 정의
const favoriteBeneficiarySchema = z.object({
  id: z.string(),
  name: z.string(),
  organizationId: z.string(),
  addedAt: z.string(),
});

const favoritesStoreSchema = z.object({
  favorites: z.array(favoriteBeneficiarySchema),
});

interface FavoritesState {
  favorites: z.infer<typeof favoriteBeneficiarySchema>[];
  addFavorite: (beneficiary: z.infer<typeof favoriteBeneficiarySchema>) => void;
  removeFavorite: (id: string) => void;
}

export const useFavoritesStore = create<FavoritesState>()(
  persist(
    (set) => ({
      favorites: [],
      addFavorite: (beneficiary) =>
        set((state) => ({
          favorites: [
            ...state.favorites.filter((f) => f.id !== beneficiary.id),
            {
              id: beneficiary.id,
              name: beneficiary.name,
              organizationId: beneficiary.organizationId,
              addedAt: new Date().toISOString(),
            },
          ],
        })),
      removeFavorite: (id) =>
        set((state) => ({
          favorites: state.favorites.filter((f) => f.id !== id),
        })),
    }),
    {
      name: 'disability-favorites-cache',
      storage: createJSONStorage(() => localStorage),
      version: 2, // 데이터 구조 변경 시 버전을 변경

      // 스토리지에서 파싱한 이전 버전 데이터를 검증 및 마이그레이션
      migrate: (persistedState: unknown, version: number) => {
        if (version < 2) {
          const legacy = persistedState as { favorites?: Array<Record<string, unknown>> };
          const legacyFavorites = legacy?.favorites || [];
          const updatedFavorites = legacyFavorites.map((f) => ({
            id: (f.id || f.uid || '') as string,
            name: (f.name || '알 수 없는 사용자') as string,
            organizationId: (f.organizationId || '') as string,
            addedAt: (f.addedAt || new Date().toISOString()) as string,
          }));
          return { favorites: updatedFavorites };
        }
        return persistedState;
      },

      // 오염된 캐시가 로컬스토리지에 들어왔을 때 런타임 크래시를 방지하기 위한 검증 가드
      onRehydrateStorage: () => (state) => {
        if (state) {
          const check = favoritesStoreSchema.safeParse(state);
          if (!check.success) {
            console.error('로컬스토리지 데이터 손상 감지. 캐시를 리셋합니다:', check.error);
            // 비상 탈출구: 손상된 캐시 즉시 초기화
            state.favorites = [];
          }
        }
      },
    }
  )
);
```

---

## 4. 에이전트 체크리스트

1. **역할 감사**: 새 스토어에 담으려는 것이 도메인 데이터(Firestore 문서)라면 스토어를 만들지 말고 커스텀 훅으로 설계하세요 (§2). 스토어는 UI 상태만.
2. **Selector 감사**: Zustand 스토어를 사용하는 모든 코드를 생성하거나 수정할 때, 개별 필드 바인딩 혹은 `useShallow`가 적용되어 있는지 검사하세요.
3. **구독 클린업 의무**: `onSnapshot` 등 리스너는 훅의 `useEffect`에서 등록하고 반드시 cleanup으로 해제하세요. 스토어에 unsubscribe 함수를 보관하는 설계가 보이면 §2의 훅 패턴으로 바꾸세요.
4. **PWA 로컬 캐싱 안전 장치**: 스토리지 캐싱(`persist`) 적용 시 `version` 및 마이그레이션 전략이 마련되어 있는지 체크하세요.
