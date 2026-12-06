---
name: modify-firestore-schema
description: 기존 Firestore 컬렉션에 새 필드를 추가하거나 데이터 구조를 변경할 때의 타입 수정 및 CRUD 함수 반영 패턴 가이드
---

# Firestore 스키마 변경 및 CRUD 함수 연동 스킬

Firestore의 데이터 모델에 변화(필드 추가 등)가 발생했을 때, Zod 스키마·타입 정의부터 `lib/firestore` 접근 로직, 보안 규칙까지 누락 없이 반영하기 위한 스킬입니다.

## 1. Zod 스키마 + 타입 정의 수정 (`src/schemas/`, `src/types/`)

이 프로젝트의 도메인 모델은 **Zod 스키마가 단일 진실**이고, TS 타입은 `z.infer`로 파생됩니다. 도메인에 따라 스키마가 `src/schemas/{domain}.ts`에 있고 `src/types/{domain}.ts`가 재수출하거나(예: `src/types/activityRecord.ts` → `export * from '../schemas/activityRecord'`), `src/types/{domain}.ts`에 스키마가 직접 정의되어 있습니다(예: `src/types/cityHoursSetting.ts`). 먼저 해당 도메인의 스키마 위치를 확인하세요.

> **핵심 원칙 1 — 선택적 선언**: 구형 문서에는 새 필드가 없으므로, 새 필드는 반드시 없어도 파싱이 통과하도록 선언합니다.
> **핵심 원칙 2 — 필드별 `.catch()` 폴백**: 이 저장소는 `as` 캐스팅·bare `parse()`를 금지합니다([AI_RULES.md](../../../AI_RULES.md) Rule 1). CRUD 모듈의 공용 파서 `src/lib/firestore/parseDoc.ts`(`createDocParser`)는 **모든 필드에 `.catch` 폴백이 있다는 전제**로 동작하므로, 새 필드에도 반드시 폴백을 붙입니다.

```typescript
// 예: src/schemas/activityRecord.ts 의 실제 패턴
export const ActivityRecordSchema = z.object({
    id: z.string().catch(''),
    orgId: z.string().catch(''),
    // 새로 추가하는 필드 — 없거나 깨진 값이어도 렌더가 죽지 않게
    memo: z.string().nullish().catch(null),
    isActive: z.boolean().nullish().catch(null),
    // ...
});
export type ActivityRecord = z.infer<typeof ActivityRecordSchema>;
```

> Zod 폴백·에러 처리 심화 패턴은 [advanced-zod-error-handling 스킬](../advanced-zod-error-handling/SKILL.md) 참고.

## 2. Firestore CRUD 함수 적용 (`src/lib/firestore/`)

### 파일 모듈 구조
`src/lib/firestore/` 폴더 내 도메인별 파일(`activityPlans.ts`, `users.ts` 등)에 데이터 접근 로직이 존재합니다. 새 필드를 저장, 수정, 조회하기 위해 로직을 갱신합니다.
새로 함수를 만들었다면 반드시 `src/lib/firestore/index.ts` 파일에서 re-export 해야 컴포넌트가 접근할 수 있습니다.

```typescript
// 예: src/lib/firestore/organizations.ts

export const createOrganization = async (data: Record<string, unknown>) => {
    // 새 필드를 반영할 땐 서버 시간 동기화를 잊지 마세요.
    const docRef = await addDoc(collection(db, 'organizations'), {
        ...data,
        createdAt: serverTimestamp(),
    });
    return docRef.id;
};

// ...
```

읽기 경로는 `createDocParser(스키마, 라벨)` 또는 도메인별 `fromDoc`이 `safeParse`로 검증하므로, 스키마만 제대로 갱신하면 자동으로 새 필드가 흘러나옵니다.

## 3. firestore.rules 검토 — 필드 가드에 막히지 않는가

`firestore.rules`에는 컬렉션별로 **필드 화이트리스트/블랙리스트 가드**가 걸려 있어, 스키마에 필드를 추가해도 규칙이 쓰기를 거부할 수 있습니다. 대상 컬렉션의 `match` 블록을 반드시 읽고 확인하세요:

1. **`affectedKeys().hasOnly([...])` 화이트리스트**: 나열된 필드만 update 가능 — 새 필드를 클라이언트에서 수정하게 하려면 목록에 추가해야 합니다 (예: `notifications` update는 `['read', 'updatedAt']`만 허용).
2. **`affectedKeys().hasAny([...])` 차단 목록**: 플랫폼/Cloud Functions 전용 필드 — 새 필드가 서버 전용이라면 여기에 추가해 테넌트 admin의 위변조를 막습니다 (예: `organizations`의 `status`·`aiVerified` 등).
3. **`orgFieldUnchanged('orgId' | 'organizationId')`**: 조직 격리 필드는 update로 변경 불가. 격리 필드명이 컬렉션마다 다릅니다 — `orgId` vs `organizationId` 대조표는 [AGENTS_SHARED.md §4](../../../AGENTS_SHARED.md) 참고 (새 컬렉션은 `orgId`로 통일).

규칙을 수정했다면 `npm run test:rules`(에뮬레이터 포함은 `npm run test:rules:ci`)로 검증하고, 상세 패턴은 [firestore-rules 룰](../../rules/firestore-rules.md)을 따릅니다.

## 4. UI 적용 및 하위 호환성 렌더링

UI에서 새로 추가된 필드를 그릴 때, 해당 값이 없는 기존 데이터를 위한 방어 코드를 작성합니다.

```tsx
{/* 옵셔널 체이닝 및 조건부 렌더링 활용 */}
{item.message && (
    <div className="mt-2 text-sm text-surface-700 dark:text-surface-300">
        📝 메모: {item.message}
    </div>
)}

{/* boolean 타입일 경우 명시적 체크 (undefined 대비) */}
<span className={`badge ${item.isActive === false ? 'bg-red-500' : 'bg-green-500'}`}>
    상태
</span>
```

## 5. 최종 체크리스트

1. [ ] 도메인 Zod 스키마(`src/schemas/` 또는 `src/types/`)에 새 필드를 **`.catch()`/`.nullish().catch(null)` 폴백과 함께** 추가했는가? (타입은 `z.infer`로 자동 파생)
2. [ ] `src/lib/firestore/` 에 해당 필드를 읽고 쓰는 로직이 제대로 포함되었는가? (신규 함수의 경우 `index.ts`에 re-export 했는가?)
3. [ ] `firestore.rules`의 해당 컬렉션 필드 가드(`hasOnly`/`hasAny`/`orgFieldUnchanged`)에 새 필드가 막히거나, 반대로 서버 전용 필드가 노출되지 않는지 확인했는가? (수정 시 `npm run test:rules`)
4. [ ] 조직 격리 필드명(`orgId` vs `organizationId`)을 대조표에서 확인하고 쿼리에 포함했는가?
5. [ ] 새 필드를 기준으로 `orderBy`나 복합 쿼리(Where + OrderBy)를 사용한다면 `firestore.indexes.json`에 인덱스 설정을 추가했는가?
6. [ ] 컴포넌트단에 옵셔널 체이닝(`?.`)이나 조건부 렌더링을 적용하여 레거시 데이터 접근 시 터지지 않는지 확인했는가?
7. [ ] `npx tsc --noEmit` 명령어로 전체 타입 검증을 통과하는지 확인했는가?
