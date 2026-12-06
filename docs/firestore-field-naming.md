# Firestore 격리 필드(orgId / organizationId) 매핑 문서

> 멀티테넌트(기관별) 데이터 격리에 사용되는 필드명이 컬렉션마다 다릅니다.
> 이 문서는 `firestore.rules`에 정의된 실제 격리 필드명을 컬렉션별로 정리합니다.

---

## 1. 격리 필드 개요

이 프로젝트는 **Custom Claims 기반 기관 격리** 방식을 사용합니다.

- 사용자의 JWT Custom Claims에 `orgId`가 포함됩니다.
- 각 문서에 기관 식별 필드가 저장되며, 보안 규칙에서 `request.auth.token.orgId`와 비교하여 접근을 제어합니다.
- **격리 필드명이 컬렉션마다 다릅니다** (`orgId` 또는 `organizationId`).

---

## 2. 컬렉션별 격리 필드 매핑

### 2.1 최상위 컬렉션 — `orgId` 사용

| 컬렉션 | 격리 필드 | 비고 |
|--------|-----------|------|
| `beneficiaries` | `orgId` | 이용자 |
| `beneficiaryMonthlyActivities` | `orgId` | 이용자 월별 활동 정보 |
| `groups` | `orgId` | ~~반 편성~~ **레거시(사용 중단)** — 앱 코드 제거됨, 규칙은 읽기 전용. 반 편성은 `organizations.beneficiaryGroups` + `classMatchings` |
| `programs` | `orgId` | 프로그램 분류표 |
| `activityPlans` | `orgId` | 월간 활동계획 |
| `activityRecords` | `orgId` | 실제 활동기록 |
| `voucherPayments` | `orgId` | 바우처 결제 |
| `substituteStaff` | `orgId` | 대체인력 |

### 2.2 최상위 컬렉션 — `organizationId` 사용

| 컬렉션 | 격리 필드 | 비고 |
|--------|-----------|------|
| `users` | `organizationId` | 사용자 프로필 |
| `classMatchings` | `organizationId` | 반별 매칭 |
| `notifications` | `organizationId` | 알림 (+ `targetUid`로 추가 필터) |
| `feedbacks` | `organizationId` | 피드백 (superAdmin 전용 읽기) |

### 2.3 서브컬렉션 (경로 기반 격리)

서브컬렉션은 상위 문서의 경로(`organizations/{orgId}/...`)로 자연스럽게 격리되므로, 문서 내부에 별도 격리 필드가 없습니다.

| 서브컬렉션 경로 | 상위 컬렉션 | 비고 |
|----------------|------------|------|
| `organizations/{orgId}/customHolidays` | `organizations` | 커스텀 휴일 |
| `organizations/{orgId}/preRegistered` | `organizations` | 직원 사전 등록 |
| `organizations/{orgId}/stats` | `organizations` | 집계 통계 (CF 전용 쓰기) |
| `organizations/{orgId}/scheduleSettings` | `organizations` | 일정 설정 이력 |
| `organizations/{orgId}/cityHoursSettings` | `organizations` | 시비 기본 시간 이력 |
| `organizations/{orgId}/dailyPlanTemplates` | `organizations` | 하루 계획틀 |
| `organizations/{orgId}/employeeStatusLogs` | `organizations` | 직원 재직 상태 로그 |
| `organizations/{orgId}/programChangeLogs` | `organizations` | 프로그램 변경 감사 로그 |
| `beneficiaries/{docId}/hourHistories` | `beneficiaries` | 이용자 시간 변경 이력 (`orgId` 필드 포함) |

### 2.4 격리 필드 없음 (다른 방식으로 접근 제어)

| 컬렉션 | 접근 제어 방식 | 비고 |
|--------|---------------|------|
| `organizations` | 경로 파라미터 `{orgId}` | 기관 자체 문서 |
| `favorites` | `userId == request.auth.uid` | 사용자별 개인 데이터 |
| `orgApplications` | `applicantEmail == request.auth.token.email` | 기관 신청 |
| `orders` | `uid == request.auth.uid` | 결제 주문 (CF 전용 쓰기) |
| `payments` | `uid == request.auth.uid` | 결제 내역 |
| `system` | `isSuperAdmin()` / `isSignedIn()` | 시스템 전역 설정 |

---

## 3. 왜 필드명이 다른가?

### 역사적 이유

프로젝트 초기에 `users`와 `notifications` 등의 컬렉션이 `organizationId`라는 이름으로 설계되었습니다.
이후 추가된 도메인 컬렉션(`beneficiaries`, `activityRecords` 등)은 더 짧은 `orgId`를 사용하게 되었습니다.

### 통일하지 않는 이유

- 필드명을 변경하려면 **모든 기존 문서의 마이그레이션**이 필요합니다.
- `firestore.rules`의 `orgFieldUnchanged()` 함수로 격리 필드 변경이 차단되어 있어, 클라이언트에서는 직접 변경할 수 없습니다.
- 마이그레이션 도중 보안 규칙의 일관성 유지가 어렵습니다.
- 현재 상태에서 보안상 문제가 없으므로, **새 컬렉션은 `orgId`를 표준으로** 사용하되 기존 컬렉션은 그대로 유지합니다.

---

## 4. 개발 시 주의사항

### 4.1 새 컬렉션 추가 시

- **`orgId`를 표준 필드명으로 사용**합니다.
- `firestore.rules`에서 `orgFieldUnchanged('orgId')` 가드를 반드시 추가합니다.
- 타입 정의(`src/types/`)에 `orgId: string` 필드를 포함합니다.

### 4.2 쿼리 작성 시

```typescript
// ✅ 올바른 예시 — 컬렉션에 맞는 필드명 사용
// beneficiaries → orgId
where('orgId', '==', currentOrgId)

// classMatchings → organizationId
where('organizationId', '==', currentOrgId)

// ❌ 잘못된 예시 — 필드명 혼동
// beneficiaries에 organizationId를 사용하면 결과가 비어 보안 사고가 아닌 기능 장애 발생
where('organizationId', '==', currentOrgId)  // beneficiaries에서는 동작하지 않음
```

### 4.3 보안 규칙 변경 시

`firestore.rules`에서 격리 조건을 수정할 때는 반드시 이 문서의 매핑 표를 참고하여
올바른 필드명(`orgId` 또는 `organizationId`)을 사용해야 합니다.

---

## 5. 빠른 참조표

| 필드명 | 사용 컬렉션 (최상위) |
|--------|---------------------|
| `orgId` | beneficiaries, beneficiaryMonthlyActivities, programs, activityPlans, activityRecords, voucherPayments, substituteStaff, ~~groups(레거시)~~ |
| `organizationId` | users, classMatchings, notifications, feedbacks |
| (경로 격리) | organizations 서브컬렉션 전체 |
| (uid 기반) | favorites, orders, payments, orgApplications |
