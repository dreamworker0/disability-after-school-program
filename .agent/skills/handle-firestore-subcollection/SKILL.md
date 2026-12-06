---
name: handle-firestore-subcollection
description: Firestore 서브컬렉션을 올바르게 설계하고 보안 규칙을 작성하는 패턴 가이드. 서브컬렉션 신규 추가 또는 권한 오류가 발생했을 때 참고한다.
---

# Firestore 서브컬렉션 설계 & 보안 규칙 가이드

## 1. 언제 서브컬렉션을 사용하는가

| 상황 | 권장 구조 |
|------|----------|
| 상위 문서(기관 등)별로 독립적인 설정을 관리할 때 | 서브컬렉션 ✅ |
| 단순 배열로 관리 가능한 적은 수의 항목 | 배열 필드 ✅ |
| 100개 이상의 항목이 동적으로 추가/삭제됨 | 서브컬렉션 ✅ |
| 항목에 대한 독립적인 보안 규칙이 필요 | 서브컬렉션 ✅ |

---

## 2. 현재 프로젝트의 서브컬렉션 — 직접 조회

서브컬렉션 목록은 계속 늘어나므로 문서 스냅샷을 믿지 말고 항상 규칙 파일에서 직접 확인한다:

```bash
grep -n "match /" firestore.rules
```

현재(2026-07 기준) 두 부모 아래에 서브컬렉션이 있다:

- **`organizations/{orgId}/…`** — 기관별 설정·이력 다수: `customHolidays`, `preRegistered`, `stats`(Functions 전용 쓰기), `scheduleSettings`, `cityHoursSettings`, `paymentThresholdSettings`, `cityGroupTypeSettings`, `dailyPlanTemplates`, `employeeStatusLogs`, `programChangeLogs`
- **`beneficiaries/{docId}/hourHistories/{historyId}`** — 이용자 시간 변경 이력

문서 ID는 대부분 `addDoc` 자동 ID이고, 설정류(cityHoursSettings 등)는 `effectiveFrom` 필드 기반 이력으로 조회한다 (예: `src/lib/firestore/cityHoursSettings.ts`).

---

## 3. 서브컬렉션 Firestore 규칙 패턴

### ❌ 잘못된 패턴 (가장 흔한 실수)

```
// 최상위에 서브컬렉션 규칙을 작성하면 절대 매칭되지 않음
match /cityHoursSettings/{docId} {
    allow read: if isOrgMember(docId);  // ❌ 이렇게 하면 안됨
}
```

### ✅ 올바른 패턴 A — 부모 와일드카드 상속 (organizations 하위 표준)

```
match /organizations/{orgId} {
    // 기관 문서 규칙
    allow read: if isOrgMember(orgId) || isSuperAdmin();

    // 서브컬렉션은 반드시 부모 match 블록 안에 중첩
    match /cityHoursSettings/{settingId} {
        allow read: if isOrgMember(orgId) || isSuperAdmin();  // ← orgId는 부모에서 상속
        allow write: if isOrgAdmin(orgId) || isSuperAdmin();
    }
}
```

> ⚠️ **핵심**: 서브컬렉션 규칙의 `orgId`는 **부모 match 블록의 와일드카드**를 그대로 참조한다.
> 서브컬렉션 내부에서 `userOrgId()`를 쓸 수도 있지만, 부모 `orgId`와 비교하는 것이 더 명확하다.

### ✅ 올바른 패턴 B — 문서 자체의 orgId 필드 검사 (부모 ID가 orgId가 아닐 때)

부모 와일드카드가 기관 ID가 아닌 경우(예: `beneficiaries/{docId}`)는 서브컬렉션 문서가 자체 `orgId` 필드를 갖고, 그 값으로 검사한다. 실제 `hourHistories` 규칙:

```
match /beneficiaries/{docId} {
    // ...
    match /hourHistories/{historyId} {
        allow read: if isOrgMember(resource.data.orgId) || isSuperAdmin();
        allow create: if canWriteMenu(request.resource.data.orgId, 'beneficiaries');
        allow update: if canWriteMenu(resource.data.orgId, 'beneficiaries')
                      && orgFieldUnchanged('orgId');
        allow delete: if canWriteMenu(resource.data.orgId, 'beneficiaries');
    }
}
```

이 패턴에서는 문서 생성 시 `orgId` 필드를 반드시 저장해야 하고, `orgFieldUnchanged('orgId')`로 격리 필드 변조를 막는다.

---

## 4. 프론트엔드 접근 코드 패턴

실전 레퍼런스: `src/lib/firestore/cityHoursSettings.ts` (자동 ID + `effectiveFrom` 이력 + Zod `safeParse` 폴백).

### 4.1 서브컬렉션 경로 구성

```typescript
import { collection, doc, query, getDocs, addDoc, updateDoc, orderBy, serverTimestamp } from 'firebase/firestore';
import { db } from '../firebase';

const SUB_COL = 'cityHoursSettings';

// 서브컬렉션 전체 컬렉션 참조
const colRef = (orgId: string) => collection(db, 'organizations', orgId, SUB_COL);

// 서브컬렉션 문서 참조
const docRef = (orgId: string, settingId: string) =>
    doc(db, 'organizations', orgId, SUB_COL, settingId);
```

### 4.2 CRUD 패턴

```typescript
// 조회 (이력 전체 — effectiveFrom 내림차순, Zod safeParse는 fromDoc/createDocParser가 담당)
export const getCityHoursSettings = async (orgId: string) => {
    const snap = await getDocs(query(colRef(orgId), orderBy('effectiveFrom', 'desc')));
    return snap.docs.map(d => fromDoc(d.id, d.data() as Record<string, unknown>));
};

// 추가 (자동 ID)
export const addCityHoursSetting = async (orgId: string, data: CityHoursSettingFormData) => {
    const ref = await addDoc(colRef(orgId), {
        ...data,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
    });
    return ref.id;
};

// 수정
export const updateCityHoursSetting = async (orgId: string, settingId: string, data: Partial<CityHoursSettingFormData>) => {
    await updateDoc(docRef(orgId, settingId), { ...data, updatedAt: serverTimestamp() });
};
```

---

## 5. React 훅에서의 사용 주의사항

### ❌ 잘못된 훅 작성 (HMR 시 무한 루프 유발)

```typescript
// orgId가 undefined일 때 의존성 배열에 넣으면 계속 재실행됨
useEffect(() => {
    if (!orgId) return;
    fetchData(orgId);
}, [orgId, someObjectRef]);  // ❌ 객체 레퍼런스를 의존성으로 넣지 말 것
```

### ✅ 올바른 훅 작성

```typescript
// orgId가 확실히 string인지 확인 후 실행
useEffect(() => {
    if (!orgId || typeof orgId !== 'string') return;

    let cancelled = false;
    const fetchData = async () => {
        try {
            const data = await getCityHoursSettings(orgId);
            if (!cancelled) setSettings(data);
        } catch (err) {
            if (!cancelled) console.error('시비 설정 로드 실패:', err);
        }
    };

    fetchData();
    return () => { cancelled = true; };
}, [orgId]);  // ✅ primitive 타입만 의존성으로 사용
```

---

## 6. 권한 오류 디버깅 체크리스트

권한 오류(`Missing or insufficient permissions`)가 발생했을 때 순서대로 확인한다:

1. **규칙 구조 확인**: 서브컬렉션 규칙이 부모 `match` 블록 **안**에 있는가?
2. **orgId 확인**: 서브컬렉션 규칙에서 사용하는 `orgId`가 부모 와일드카드(패턴 A) 또는 문서 필드(패턴 B)에서 올바르게 오는가?
3. **인증 클레임 확인**: 로그인된 사용자의 커스텀 클레임 `orgId`·`role`이 올바른 값인가? (클레임 키는 `orgId`다 — `users` 문서의 필드명은 `organizationId`지만 `setCustomClaims` 트리거가 클레임에는 `orgId`로 싣는다. `functions/src/triggers/setCustomClaims.ts` 참고)
   ```typescript
   // 브라우저 콘솔에서 확인
   const token = await auth.currentUser?.getIdTokenResult();
   console.log(token?.claims);  // orgId, role 값 확인
   ```
4. **배포 여부 확인**: 규칙 변경 후 배포했는가? (master 푸시 시 deploy.yml이 rules를 함께 배포; 수동은 `firebase deploy --only firestore:rules`)
5. **SuperAdmin 우회 테스트**: SuperAdmin 계정으로 접근 시 성공하면 일반 규칙 문제

---

## 7. 에이전트 지침

- 서브컬렉션 규칙을 작성할 때 **반드시** 부모 `match` 블록 내부에 중첩시킨다.
- 서브컬렉션 권한 오류가 발생하면 **배포 여부**를 먼저 확인한다 (로컬 규칙 변경 후 미배포가 흔한 원인).
- 새 서브컬렉션 생성 시: `firestore.rules` 수정 → `npm run test:rules`로 검증(룰 단위 테스트는 `tests/firestore-rules/`에 추가, 에뮬레이터 래핑은 `npm run test:rules:ci`) → 배포(master 푸시 또는 `firebase deploy --only firestore:rules`) 순서를 따른다.
