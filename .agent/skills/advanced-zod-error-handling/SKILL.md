---
name: advanced-zod-error-handling
description: Zod 스키마 신규 작성부터 Firestore/외부 API 데이터의 안전한 파싱(safeParse·.catch() 폴백)과 손상 데이터 로깅까지 — 이 프로젝트의 Zod 검증 전 과정을 다루는 단일 가이드. 스키마를 만들거나 데이터 바인딩 코드를 작성/수정할 때 사용
---

# Zod 검증 스킬 (작성 + 안전 파싱 + 에러 핸들링)

Firestore/외부 API 데이터를 화면에 바인딩하는 모든 경로에 적용되는 단일 Zod 가이드다. 근거 룰은 [AI_RULES.md Rule 1](../../../AI_RULES.md): **`as` 단언 바인딩 금지, 에러 처리 없는 `schema.parse()` 금지.** 파싱이 실패해도 렌더링은 죽지 않아야 한다 — `safeParse()` 또는 스키마 자체의 `.catch()` 폴백으로 항상 렌더링 가능한 값을 반환한다.

> 구(舊) `add-zod-validation` 스킬은 이 문서로 통합되어 `_archive/`로 이동했다. bare `parse()` 예시를 따라 하지 말 것.

---

## 1. 스키마 작성 컨벤션

- **위치**: `src/schemas/{도메인}.ts` (예: `activityRecord.ts`, `beneficiary.ts`). 대부분 `src/schemas/index.ts`에서 재수출한다. 공통 유틸은 `src/schemas/common.ts`.
- **네이밍**: 스키마 `XxxSchema`, 타입은 `export type Xxx = z.infer<typeof XxxSchema>`.
- **폼 입력용 파생 스키마**: 서버 관리 필드를 `.omit()`으로 제거한 `XxxFormDataSchema`를 같은 파일에 둔다 (예: `ActivityRecordFormDataSchema = ActivityRecordSchema.omit({ id, orgId, createdBy, createdAt, updatedAt })`).
- **날짜/Timestamp 필드**: 직접 union을 만들지 말고 `common.ts`의 `dateStringOrTimestamp`(Timestamp/ISO 문자열/Date → ISO 문자열 정규화) 또는 `timestampSchema`(→ Date)를 쓴다.

### 실제 패턴 — 모든 필드에 `.catch()` 폴백 (`src/schemas/activityRecord.ts`)

이 프로젝트의 스키마는 **필드 단위로 `.catch()` 폴백**을 달아, 일부 필드가 손상돼도 문서 전체 파싱이 실패하지 않게 한다:

```typescript
import { z } from 'zod';
import { dateStringOrTimestamp } from './common';

export const ActivityRecordSchema = z.object({
  id: z.string().catch(''),
  orgId: z.string().catch(''),
  beneficiaryName: z.string().catch(''),
  timeSlot: z.string().nullish().catch(null),          // 선택 필드: nullish + null 폴백
  status: z.enum(['completed', 'hidden', 'pending_review', 'absent']).nullish().catch(null),
  createdAt: dateStringOrTimestamp.catch(''),
  // ...
});
export type ActivityRecord = z.infer<typeof ActivityRecordSchema>;
```

### 폴백 발생을 관측해야 하는 필드 — `withCatchLog` (`src/schemas/beneficiary.ts`)

조용히 기본값으로 덮으면 안 되는(데이터 손상을 알아채야 하는) 필드는 `common.ts`의 `withCatchLog(fallback)`을 `.catch()`에 넣는다. 폴백 반환과 동시에 콘솔 warn + Sentry warning을 남긴다:

```typescript
import { withCatchLog, dateStringOrTimestamp } from './common';

name: z.string().min(1, "이름은 필수입니다.").catch(withCatchLog('이름 없음')),
isActive: z.boolean().catch(withCatchLog(true)),
birthDate: dateStringOrTimestamp.catch(withCatchLog('')),
```

## 2. Firestore 패칭 통합 — 직접 파싱하지 말고 공용 헬퍼를 쓴다

`src/schemas/common.ts`에 안전 파싱 헬퍼 2종이 이미 있다. CRUD 함수(`src/lib/firestore/*.ts`)에서 스냅샷을 손으로 `parse()`하지 않는다:

```typescript
// (a) 스냅샷 단건/목록 변환 — fromFirestore(snapshot, schema)
//     내부적으로 safeParse → 실패 시 captureError(Sentry) 후 원본+id 반환 (크래시 방지)
import { fromFirestore } from '../../schemas/common';
const holidays = snap.docs.map(d => fromFirestore(d, CustomHolidaySchema)); // 실제: src/lib/firestore/holidays.ts

// (b) 컬렉션 참조에 아예 컨버터를 붙일 때 — createZodConverter(schema)
//     fromFirestore 훅에서 safeParse + Sentry 로깅을 동일하게 수행
const userConverter = createZodConverter(userSchema); // 실제: src/lib/firestore/users.ts
collection(db, 'users').withConverter(userConverter);
```

두 헬퍼 모두 **파싱 실패를 Sentry에 기록하되(문서 경로·필드·원본 데이터 포함) 렌더링은 계속**되게 설계돼 있다. 새 컬렉션을 붙일 때도 이 둘 중 하나를 재사용한다.

## 3. 헬퍼 밖에서 직접 파싱해야 할 때 — `safeParse` 원칙

폼 제출값·Cloud Function 응답·localStorage 캐시 등 스냅샷이 아닌 데이터를 검증할 때는 `safeParse`를 쓰고, 실패 분기에서 (1) 로깅과 (2) 안전한 기본값 반환을 모두 처리한다:

```typescript
const parsed = z.array(BeneficiarySchema).safeParse(rawData);
if (!parsed.success) {
    // 원본과 Zod 에러를 묶어 기록해야 나중에 어떤 문서가 손상됐는지 추적 가능
    captureError(new Error('[Zod] beneficiaries 파싱 실패'), {
        errors: parsed.error.format(),
        rawData,
    });
    return []; // 렌더링 가능한 폴백
}
return parsed.data;
```

- **금지**: `schema.parse(data)` 단독 사용(throw가 그대로 렌더 크래시로 이어짐), `data as Beneficiary` 단언 바인딩.
- 배열 데이터는 §1처럼 아이템 스키마에 `.catch()`가 걸려 있으면 개별 아이템 손상이 전체 배열 실패로 번지지 않는다 — **아이템 단위 폴백을 우선**하고, `safeParse` 실패 분기는 최후 방어선으로 둔다.
- react-hook-form 등 폼 라이브러리는 이 프로젝트에 **설치되어 있지 않다**. 폼 검증도 `XxxFormDataSchema.safeParse()`로 직접 수행한다.

## 4. 테스트

폴백·로깅 동작은 `src/__tests__/schemas/common.test.ts`가 커버한다(`withCatchLog`, `createZodConverter`). 새 스키마에 커스텀 폴백/변환 로직을 넣었다면 같은 방식으로 손상 입력 케이스를 추가한다. 손상 데이터 모킹 패턴은 [write-test](../write-test/SKILL.md) 참고.

## 5. 체크리스트

- [ ] 스키마는 `src/schemas/{도메인}.ts`, 네이밍 `XxxSchema` + `z.infer` 타입
- [ ] 필드마다 `.catch()` 폴백 (관측 필요 필드는 `.catch(withCatchLog(...))`)
- [ ] 날짜/Timestamp는 `dateStringOrTimestamp`/`timestampSchema` 재사용
- [ ] Firestore 스냅샷은 `fromFirestore()` 또는 `createZodConverter()` 경유 — 손 파싱 금지
- [ ] bare `schema.parse()` 없음, `as` 단언 바인딩 없음 (AI_RULES Rule 1)
- [ ] `safeParse` 실패 분기에서 원본+에러 로깅 후 렌더링 가능한 폴백 반환
