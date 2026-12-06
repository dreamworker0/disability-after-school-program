---
description: Firestore & Storage 보안 규칙 수정 가이드. firestore.rules 또는 storage.rules를 수정할 때 반드시 참고한다.
---

# 🔒 Firestore & Storage 보안 규칙 가이드

이 문서는 `firestore.rules`와 `storage.rules`를 수정할 때 따라야 할 규칙이다.
**문서보다 실제 파일이 우선이다** — 규칙을 추가하기 전에 반드시 `firestore.rules` 현재 내용을 읽고 기존 패턴을 따른다.

---

## 1. Custom Claims 기반 권한 체계

권한 검증은 Firestore `users` 문서 조회가 아니라 **Auth Custom Claims**(`request.auth.token.role`, `request.auth.token.orgId`)로 수행한다. `get()` 호출 없이 평가되므로 빠르고 읽기 비용이 없다.

- Claims는 Cloud Functions에서 설정된다: `functions/src/triggers/setCustomClaims.ts`(users 문서 변경 트리거)와 `functions/src/api/joinOrganization.ts`(기관 가입 시).
- Claims 변경은 토큰 재발급 전까지 반영되지 않는다 — 클라이언트에서 `getIdToken(true)` 갱신이 필요할 수 있다.

### 1.1 헬퍼 함수 (firestore.rules 상단에 정의)

현재 정의된 헬퍼 함수들을 **우선 재사용**한다:

| 함수 | 용도 |
|------|------|
| `isSignedIn()` | 로그인 여부 (`request.auth != null`) |
| `isSuperAdmin()` | `request.auth.token.role == 'superAdmin'` |
| `isOrgMember(orgId)` | `request.auth.token.orgId == orgId` — 해당 기관 소속 여부 |
| `isOrgAdmin(orgId)` | 해당 기관 소속 + `role == 'admin'` |
| `isOwner(uid)` | 자신의 문서 여부 (`request.auth.uid == uid`) |
| `userOrgId()` | 현재 사용자의 orgId claim |
| `getOrgEmployeePerms(orgId)` | 기관 문서의 `employeeMenuPermissions` 맵 조회 (**get() 1회 비용**) |
| `employeeMenuRead(orgId, menuKey)` | 직원에게 해당 메뉴 read 이상 위임됐는지 |
| `employeeMenuWrite(orgId, menuKey)` | 직원에게 해당 메뉴 write 위임됐는지 |
| `canWriteMenu(orgId, menuKey)` | `isOrgAdmin() \|\| isSuperAdmin() \|\| employeeMenuWrite()` — **기관 데이터 쓰기 규칙의 표준 진입점** |
| `orgFieldUnchanged(field)` | update 시 org 격리 필드가 변경되지 않았는지 |

### 1.2 직원 메뉴 위임 (employeeMenuPermissions)

`organizations/{orgId}.employeeMenuPermissions: { [menuKey]: 'read' | 'write' }` 맵으로 기관 admin이 employee에게 메뉴별 쓰기 권한을 위임한다. `canWriteMenu(orgId, menuKey)`가 admin/superAdmin fast-path를 먼저 타므로, get() 비용은 employee 요청에서만 발생한다. 기존 menuKey(`beneficiaries`, `activityRecords`, `activityPlans`, `programs`, `vouchers`, `classMatching`, `monthlyActivityReport`, `dailyPlanTemplates` 등)를 재사용하고, 새 메뉴를 만들 때만 키를 추가한다.

### 1.3 ⛔ superAdmin 와일드카드는 없다

`firestore.rules`에는 `match /{document=**} { allow read, write: if isSuperAdmin(); }` 같은 **전역 와일드카드가 존재하지 않는다** (과거 문서의 잘못된 서술). 따라서:

- superAdmin 접근이 필요한 규칙에는 **각 allow 절에 `|| isSuperAdmin()`을 직접 명시**해야 한다.
- 이를 빠뜨리면 superAdmin이 실제로 차단된다 — "와일드카드가 어차피 열어준다"고 가정하지 말 것.
- **예외 — 기관 업무 데이터의 read 에는 일부러 넣지 않는다.** `beneficiaries`·`hourHistories`·`beneficiaryMonthlyActivities`·`groups`·`classMatchings`·`programs`·`activityPlans`·`activityRecords`·`voucherPayments`·`substituteStaff` 는 `isOrgMember` 만 읽는다(결정 29-C, [role-based-access §2.1](role-based-access.md)). 새 업무 컬렉션도 같다. `tests/firestore-rules/superAdminBusinessRead.test.ts` 가 거부를 고정한다.

---

## 2. 조직 격리 (Multi-tenancy)

### 2.1 격리 필드 이름은 컬렉션마다 다르다

| 필드명 | 컬렉션 |
|--------|--------|
| `orgId` | `beneficiaries`, `beneficiaryMonthlyActivities`, `groups`, `programs`, `activityPlans`, `activityRecords`, `voucherPayments`, `substituteStaff` 등 대부분 |
| `organizationId` | `users`, `classMatchings`, `notifications`(발신자 org 태깅) |

규칙·쿼리를 쓰기 전에 해당 컬렉션의 실제 필드명을 확인한다 (`coding-conventions.md` §3.3 매핑 참조).

### 2.2 orgFieldUnchanged — 격리 필드 불변성

update 권한 검사는 **기존 문서의 orgId**(`resource.data`) 기준이므로, 격리 필드 자체의 변경을 막지 않으면 자기 기관 문서의 orgId를 타 기관으로 바꿔 **그 기관의 쿼리 결과에 데이터를 주입**할 수 있다. 그래서 모든 기관 데이터의 update 규칙은 `&& orgFieldUnchanged('orgId')`(또는 `'organizationId'`)를 포함한다. 기관 이전이 필요하면 Cloud Functions(Admin SDK)로 처리한다.

---

## 3. 새 컬렉션 규칙 추가 패턴

실제 헬퍼를 사용한 표준 템플릿 (필드명이 `orgId`인 경우):

```
// === 컬렉션 이름 (한글) ===
match /collectionName/{docId} {
    // 기관 업무 데이터면 read 에 isSuperAdmin() 을 넣지 않는다 (§1.3 예외)
    allow read: if isOrgMember(resource.data.orgId);
    allow create: if canWriteMenu(request.resource.data.orgId, 'menuKey');
    allow update: if canWriteMenu(resource.data.orgId, 'menuKey')
                  && orgFieldUnchanged('orgId');
    allow delete: if canWriteMenu(resource.data.orgId, 'menuKey');
}
```

### 3.1 패턴별 선택 가이드

| 시나리오 | 패턴 | 실제 예 |
|---------|------|--------|
| 기관 공용 데이터 (직원 위임 가능) | 위 표준 템플릿 (`canWriteMenu`) | `beneficiaries`, `programs`, `activityPlans` |
| 관리자 전용 관리 | write에 `isOrgAdmin(...) \|\| isSuperAdmin()` | `substituteStaff`, 기관 설정 서브컬렉션 |
| 작성자 보호가 필요한 데이터 | `createdBy == request.auth.uid` 고정 + 위변조 필드 diff 차단 + `createdAt == request.time` + 작성자가 쓸 수 있는 상태값 제한 | `activityRecords` (14일 자가수정 창 — `createdAt` 이 타임스탬프가 아니면 닫힘, 직원은 `pending_review`/`absent`만) |
| 개인 데이터 | `resource.data.userId == request.auth.uid` | `favorites` |
| 시스템/서버 전용 | `allow write: if false;` (Cloud Functions Admin SDK만 쓰기) | `system`, `orders`, `organizations/{orgId}/stats` |

- create는 `request.resource.data`, read/update/delete는 `resource.data`를 기준으로 org를 검사한다.
- 클라이언트가 넣으면 안 되는 필드(승인 상태, 검증 결과 등)는 `diff().affectedKeys().hasAny([...])`로 차단한다 (`organizations`, `users` 규칙 참고).

### 3.2 서브컬렉션 — 반드시 부모 match 블록 내부에 중첩

서브컬렉션 규칙은 **절대 최상위에 작성하지 않는다**. 부모 match 블록 안에 중첩하고, 부모의 와일드카드를 orgId로 사용한다.

```
match /organizations/{orgId} {
    // 부모 문서 규칙...

    // 서브컬렉션은 부모 안에 중첩 — 부모 와일드카드(orgId)로 검증
    match /cityHoursSettings/{settingId} {
        allow read: if isOrgMember(orgId) || isSuperAdmin();
        allow write: if isOrgAdmin(orgId) || isSuperAdmin();
    }
}
```

#### 🚨 흔히 하는 서브컬렉션 규칙 실수 (주의)

1. **최상위에 서브컬렉션 규칙 작성 (절대 금지)**
   - `match /cityHoursSettings/{docId}` 처럼 최상위에 작성하면 절대 매칭되지 않거나, 다른 기관의 서브컬렉션까지 뚫릴 위험이 있다.
2. **`parentId` 대신 `userOrgId()` 직접 사용 지양**
   - 권한 검증 함수(`isOrgMember(orgId)`)에 부모 와일드카드를 파라미터로 명확하게 넘겨 검증한다. (실제 요청 경로의 부모 ID와 사용자의 소속 ID가 일치하는지 확인)

### 3.3 `resource.data` 기반 규칙 = 목록 조회에 등가 필터 필수

`allow read: if isOrgMember(resource.data.orgId)` 처럼 **문서 필드**로 권한을 판정하는 규칙은 get 에는 문제가 없지만, **list(목록 조회)에는 `resource` 가 없다**. Firestore 는 문서를 읽어 보지 않고 쿼리만으로 통과 여부를 판정하므로, 등가 필터가 없으면 규칙이 통째로 거부된다:

```
FirebaseError: Property orgId is undefined on object. for 'list' @ L201
```

그래서 **그런 컬렉션을 나열하는 모든 쿼리는 규칙이 보는 필드에 `where(...,'==',...)` 를 붙여야 한다.** 성능 최적화가 아니라 통과 조건이다.

```ts
// ❌ 거부됨 — 규칙이 resource.data.orgId 를 보는데 쿼리에 단서가 없다
await getDocs(collection(db, `beneficiaries/${id}/hourHistories`));

// ✅ 통과 — 규칙이 쿼리만 보고 판정할 수 있다
await getDocs(query(collection(db, `beneficiaries/${id}/hourHistories`), where('orgId', '==', orgId)));
```

부모 와일드카드를 orgId 로 쓸 수 있는 서브컬렉션(`organizations/{orgId}/…`)은 이 문제가 없다 — 3.2 를 따르면 자동으로 피해 간다. 부모 와일드카드가 orgId 가 아닌 경우(`beneficiaries/{docId}/hourHistories`)에만 해당한다.

두 가지를 특히 조심할 것:

- **superAdmin 으로 테스트하면 안 걸린다.** `|| isSuperAdmin()` 이 있는 규칙에서 superAdmin 은 그 항으로 통과하므로 list 가 성공한다. 반드시 기관 admin/employee 컨텍스트로 확인한다.
- **Admin SDK 는 규칙을 우회한다.** Cloud Functions 에뮬레이터 테스트나 `scripts/` 는 이 결함을 절대 못 잡는다. 클라이언트 나열 경로는 `tests/firestore-rules/` 에 list 케이스를 직접 추가한다 (`beneficiaries.test.ts` 의 `hourHistories — list 가능 여부` 참고).

삭제·정리 로직에서 특히 위험하다 — 앞 단계에서 종속 데이터를 이미 지운 뒤 나열에서 막히면, 재시도해도 같은 지점에서 실패해 복구가 불가능해진다.

---

## 4. Storage Rules

`storage.rules`도 동일하게 **Custom Claims 헬퍼**(`isSuperAdmin()`, `isOrgMember(orgId)`)를 최상단에 정의해 사용한다. `allow read, write: if request.auth != null` 같은 **로그인만 확인하는 전역 규칙은 금지** — 실제 파일은 경로별로 좁게 연다:

- `organizations/{orgId}/**` — 기관 고유번호증 사본. read/write 모두 기관 소속(claims) 또는 신청자 본인(`firestore.get()`으로 `applicantUid` 확인 — 신청자는 아직 claims가 없어 Firestore fallback 유지)으로 제한.
- `feedbacks/{userId}/…`, `feedbacks/ocr-report/{userId}/…` — 본인 폴더만 읽기/쓰기.

새 업로드 경로를 열 때는 기존 패턴대로 **크기·타입 제한**을 반드시 포함한다:

```
match /organizations/{orgId}/{allPaths=**} {
    allow write: if request.auth != null
                 && request.resource.size < 5 * 1024 * 1024  // 5MB 제한
                 && (request.resource.contentType.matches('image/.*')
                     || request.resource.contentType == 'application/pdf')
                 && isOrgMember(orgId);
}
```

---

## 5. 수정 후 검증

### 5.1 Rules 단위 테스트 (필수)

```bash
# 에뮬레이터 기반 rules 단위 테스트 (tests/firestore-rules/)
npm run test:rules
# CI와 동일하게 에뮬레이터 기동까지 포함하려면
npm run test:rules:ci
```

규칙을 수정하면 관련 시나리오 테스트를 함께 추가/갱신한다.

### 5.2 문법 검증

```bash
# Firebase CLI로 규칙 유효성 검사
firebase deploy --only firestore:rules --dry-run
```

### 5.3 배포

```bash
# Firestore + Storage 규칙만 배포 (/deploy-rules 워크플로우)
firebase deploy --only firestore:rules,storage
```

### 5.4 테스트 권장 사항

규칙 수정 후 다음 시나리오를 확인한다:
- ✅ 해당 역할의 사용자가 정상 접근 가능한지 (superAdmin 포함 — `|| isSuperAdmin()` 누락 여부. 단 기관 업무 데이터 read 는 superAdmin **거부**가 정답, §1.3)
- ✅ 다른 기관 사용자가 접근이 **차단**되는지
- ✅ 비로그인 사용자가 접근이 **차단**되는지
- ✅ update로 org 격리 필드를 바꾸는 시도가 **차단**되는지

---

## 6. 주의사항

1. **get()/exists() 제한**: 보안 규칙 평가당 최대 10회까지만 허용된다. Custom Claims 헬퍼는 get()을 쓰지 않지만, `canWriteMenu`(employee 경로)·`notificationTargetInMyOrg()` 등 get() 기반 헬퍼의 중첩 사용에 주의한다.
2. **인덱스**: 새 컬렉션에 복합 쿼리가 필요하면 `firestore.indexes.json`에 인덱스 추가
3. **배포 영향**: 규칙 변경은 **즉시 모든 사용자에게 적용**되므로, 신중하게 테스트 후 배포한다
4. **하드코딩 회피**: 특정 UID나 이메일을 규칙에 하드코딩하지 않는다 (role은 Custom Claims로 판별)
5. **Claims 지연**: 규칙이 통과해야 할 사용자가 차단된다면 토큰의 claims가 오래된 것일 수 있다 — 강제 로그아웃 대신 토큰 갱신을 먼저 시도한다 (`token-auth-resilience.md`)
