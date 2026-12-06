# ADR-0008: 고아 참조(orphan reference) 정책 — 삭제 가드·캐스케이드 분류

- **상태**: Accepted (코드·배포 완료. 기존 고아 데이터 정리만 운영 판단으로 남음 — "남은 작업" 참고)
- **날짜**: 2026-08-15

## 맥락

이용자를 삭제하면 반별 매칭 화면에 이름 대신 Firestore 문서 ID가 그대로 노출된다는 제보로
전수 조사를 했다. 원인은 삭제 함수가 부모 문서만 지우고 자식을 그대로 뒀기 때문이고,
같은 형태의 문제가 여러 삭제 경로에 퍼져 있었다.

조사에서 확인된 것:

1. **`deleteBeneficiary`** — `classMatchings`·`activityPlans`·`beneficiaryMonthlyActivities`·
   `activityRecords`가 모두 남았다. `activityRecords`는 이름이 비정규화 저장(`beneficiaryName`)돼
   있어 대시보드(`AttendanceMonitor`·`PendingRecordsList`)가 삭제된 이용자 이름을 계속 그렸고,
   `useAdminDashboardData`의 `pendingCount`는 이용자 존재를 확인하지 않아 **검토 대기 배지가
   영구히 남았다**.
2. **`deleteDailyPlanTemplate`** — 확인 문구는 "삭제하면 해당 이용자의 연결이 해제됩니다"라고
   안내했지만 해제 코드가 없었다. 연결 인원 수도 **이번 달만** 집계해, 다른 달에만 쓰인 계획틀은
   "0명"으로 보이고 경고 없이 삭제됐다.
3. **`permanentDeleteOrganization`** — 기관·소속 users 문서만 지우고 기관의 모든 도메인 데이터를
   남긴다. 규칙(`isOrgMember(resource.data.orgId)`)상 org와 멤버가 사라지면 그 orgId를 클레임에
   가진 사용자가 존재할 수 없어 **앱에서 읽지도 지우지도 못하는** 상태가 된다.

## 결정

### 1. 참조 목록은 한 곳에만 둔다

[`src/lib/firestore/beneficiaryReferences.ts`](../../src/lib/firestore/beneficiaryReferences.ts) —
의존성 없는 순수 데이터. 삭제 가드(클라이언트 SDK)와 진단 스크립트(Admin SDK)가 **같은 파일을
공유**한다. 목록이 갈라지면 "가드는 막았는데 정리는 못 찾는" 상태가 되기 때문이다.
제외한 참조(`voucherPayments`·`hourHistories`·`groups`)와 그 사유도 같은 파일에 적었다.

### 2. 자식의 성격에 따라 block / cascade 를 나눈다

| 컬렉션 | 방침 | 근거 |
|---|---|---|
| `activityRecords` | **block** | 바우처 정산 근거이자 법적 증빙. 이용자와 함께 지울 수 없다 |
| `activityPlans` | cascade | 수행 전 계획. 보존 의무 없고 대상 없이는 의미 없음 |
| `beneficiaryMonthlyActivities` | cascade | 계획틀 지정·시비 적용 여부 등 이용자 종속 설정값 |
| `classMatchings` | cascade | 반 배정 정보. 남으면 화면에 문서 ID가 노출됨 |

`activityRecords`가 있는 이용자는 삭제 대신 **종결일자 입력**으로 유도한다.
종결 생명주기는 이미 [`beneficiaryPeriod.ts`](../../src/lib/beneficiaryPeriod.ts)에 있고,
종결월이 지나면 반별 매칭·월간활동보고서 대상에서 자동으로 빠진다.

계획틀→월별활동은 **참조만 해제**한다. 월별 활동정보는 특이사항 등 독립적 가치가 있고
계획틀 링크는 부가 정보이기 때문이다.

### 3. 검사는 저장 계층에 둔다

`deleteBeneficiary`·`deleteDailyPlanTemplate` **자신이** 가드를 호출한다. 화면마다 검사를
흩뿌리면 일괄 처리·다른 삭제 경로가 반드시 우회한다.

### 4. 삭제는 fail-closed, 순서는 "참조 먼저, 부모 나중"

참조 확인에 실패했을 때 잘못 허용하면 되돌릴 수 없는 고아가 남지만, 잘못 막으면 잠시 후
다시 시도하면 그만이다 — 비용이 비대칭이므로 삭제는 막는 쪽으로 실패시킨다.
(반대로 **저장**은 현장 기록 유실이 더 비싸므로 fail-open이 맞다. 같은 코드베이스에서도
동작마다 답이 다르다.)

순서도 같은 이유로 참조 정리 → 부모 삭제다. 중간에 실패해도 부모가 남아 재시도할 수 있다.

### 5. Firestore 규칙으로는 강제하지 않는다 (못 한다)

보안 규칙은 "다른 컬렉션에 이 문서를 가리키는 참조가 없음"을 증명할 수 없다.
차단은 저장 계층이 맡고, 이미 생긴 고아는 **탐지 장치**로 찾는다:

- [`scripts/diagnose-orphan-beneficiary-refs.ts`](../../scripts/diagnose-orphan-beneficiary-refs.ts) — 읽기 전용 진단
- [`scripts/cleanup-orphan-class-matchings.ts`](../../scripts/cleanup-orphan-class-matchings.ts) — 반별 매칭 고아 정리 (드라이런 기본)

## 결과

- 반별 매칭 화면은 이용자 문서가 없는 매칭을 감추고 다음 저장 때 정리한다. 이름 해석 실패 시
  문서 ID 대신 `(삭제된 이용자)`를 표시한다(`DELETED_BENEFICIARY_LABEL`).
- 활동기록이 있는 이용자는 삭제되지 않고, 종결 처리 안내가 뜬다.
- 계획틀 삭제는 전 기간 참조를 해제한 뒤 진행되며, 확인 문구가 실제 동작과 일치한다.

### 6. 기관 영구삭제는 Cloud Function 이 전량 정리한다

[`functions/src/utils/purgeOrganizationData.ts`](../../functions/src/utils/purgeOrganizationData.ts) —
기관 종속 최상위 컬렉션 12개 + `organizations/{orgId}` 서브컬렉션 전체를 지운다.
여기서도 순서는 **도메인 데이터 먼저, 기관 문서 마지막**이라 중간 실패 시 그대로 재호출하면 된다(멱등).

두 진입점이 같은 유틸을 쓴다:

- [`purgeOrganization`](../../functions/src/api/purgeOrganization.ts) (onCall, 슈퍼관리자 전용) —
  클라이언트 `permanentDeleteOrganization` 이 여기로 위임한다.
- [`autoPurgeOrgs`](../../functions/src/scheduler/autoPurgeOrgs.ts) (주 1회 스케줄) —
  이전에는 users·기관 문서만 지워 **자동 실행될 때마다 고아를 만들고 있었다**.

### 7. 직원 이탈은 익명화가 아니라 참조 정리로 푼다

초안에서는 "`onUserDelete` 처럼 익명화(tombstone)로 통일"을 제안했지만, 코드를 확인한 결과
**익명화로는 문제가 풀리지 않는다**:

- `onUserDelete` 도 익명화하면서 `organizationId` 를 null 로 지운다. 기관 멤버 쿼리
  (`where organizationId == orgId`)에 잡히지 않게 하려는 의도적 동작이다.
- 기관 이탈도 `organizationId` 가 비어야 초대 코드 화면으로 갈 수 있다(`AuthGuard.tsx:128`).

즉 어느 쪽이든 그 문서는 기관 멤버 조회 결과에서 사라지므로 "문서를 남기면 이름이 해석된다"는
전제 자체가 틀렸다. 남은 uid 를 지우는 것이 맞다.

[`functions/src/triggers/cleanupUserReferences.ts`](../../functions/src/triggers/cleanupUserReferences.ts) —
`users/{uid}` 삭제 트리거가 `classMatchings.staffId/staffIds` 와
`beneficiaries.assignedStaffUids` 에서 uid 를 제거한다. 삭제 경로가 둘(슈퍼관리자 제거 /
본인 이탈)이고 본인 이탈은 employee 권한이라 클라이언트에서 정리할 수 없어 트리거로 모았다.
담당자가 아무도 남지 않으면 떠난 직원 이름을 `staffNameOverride` 로 보존해 월간활동보고서의
담당 제공인력 칸이 빈칸이 되지 않게 한다.

### 8. 주기적 감사로 탐지한다 (자동 삭제하지 않는다)

[`functions/src/scheduler/auditOrphanReferences.ts`](../../functions/src/scheduler/auditOrphanReferences.ts) —
주 1회(화 05:00 KST) 승인 기관을 훑어 고아 참조를 세고 Discord 로 알린다. **쓰기는 하지 않는다** —
활동기록은 정산 근거라 사람이 확인해야 한다. `block` 정책 컬렉션에 고아가 나오면 가드를
우회한 경로가 있다는 뜻이라 알림 색과 문구를 달리한다.

참조 목록은 prebuild 가 `functions/src/utils/beneficiaryReferences.ts` 로 복사해 공유한다
(Cloud Functions 는 별도 패키지라 직접 import 할 수 없다). 그래서 원본은 **import 없는 순수
데이터**여야 한다.

### 9. 파괴적 함수는 에뮬레이터로 검증한다

`purgeOrganizationData` 는 기관 데이터를 통째로 지운다. mock 테스트는 "어떤 호출을 했는가"만
보여줄 뿐 "정말 남는 게 없는가"는 증명하지 못하므로, 실제 Firestore(에뮬레이터)에 문서를
심어놓고 최종 상태를 확인한다:

- [`purgeOrganizationData.emulator.test.ts`](../../functions/src/__tests__/purgeOrganizationData.emulator.test.ts) —
  전 컬렉션 삭제·서브컬렉션 재귀 삭제·**다른 기관 무영향**·멱등성·빈 기관
- [`userReferenceCleanup.emulator.test.ts`](../../functions/src/__tests__/userReferenceCleanup.emulator.test.ts) —
  담당자 승계·이름 보존·레거시 `staffId` 문서·타 기관 무영향·기관 정리 중 스킵

트리거 본체는 [`utils/userReferenceCleanup.ts`](../../functions/src/utils/userReferenceCleanup.ts) 로
분리했다(`purgeOrganizationData` 와 같은 구조). 트리거 래퍼는 얇게 두고 로직만 테스트한다.

> 이 테스트들을 붙이는 과정에서 **functions 의 에뮬레이터 테스트가 전부 깨져 있던 것**을
> 발견했다. `uuid` v14 가 ESM 전용이라 Jest(CJS)가 파싱하지 못했다
> (`SyntaxError: Unexpected token 'export'`). `transformIgnorePatterns` 로 uuid 만 예외 처리하고
> `.js` 용 ts-jest 변환을 추가해 복구했다 — 이 수정으로 기존 6개 스위트도 함께 살아났다.
> 에뮬레이터 테스트는 CI(`npm test`)에서 제외돼 있어 오래 방치돼 있었다.

## 남은 작업

1. **기존 고아 정리** — 가드는 앞으로 생길 고아만 막는다. 이미 쌓인 것은
   `scripts/diagnose-orphan-beneficiary-refs.ts` 로 확인한 뒤
   `scripts/cleanup-orphan-class-matchings.ts` 로 정리한다.
   `activityRecords`(block) 고아는 정산 근거일 수 있으므로 자동 정리 대상에서 제외했다 —
   사람이 확인 후 판단할 것.
2. **`groups` 레거시 문서 잔존** — 앱 코드와 쓰기 규칙은 제거했지만 기존 문서는 남아 있다.
   기관 영구삭제 시 `purgeOrganizationData` 가 지운다. 전량 정리가 필요하면 별도 스크립트.
