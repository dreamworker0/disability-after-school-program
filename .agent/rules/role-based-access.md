# 역할 기반 접근 권한 (RBAC) 검증 원칙

장애인활동지원앱은 시스템 관리자부터 일반 기관직원(활동지원사)까지 섞여 있는 멀티테넌트(Multi-tenant) 성격의 앱입니다. 
보안과 UX 혼동을 막기 위해 모든 개발과 에이전트의 작업 시 다음 원칙을 따르세요.

## 핵심 규칙

### 1. 클라이언트(React) 상 노출 분리
- **시스템 관리자 (Role: `superAdmin`)**: 플랫폼 전체 기관 관리, 승인 대시보드 접근 활성화 등 전체 시스템 권한 UI 렌더링.
- **기관 관리자 (Role: `admin`)**: 소속 기관의 당사자 관리, 직원 매칭, 전체 직원 활동 내역 열람 등의 버튼이 렌더링되어야 합니다.
- **기관 직원 (Role: `employee`)**: 관리자 페이지 진입 버튼(위임받지 않은 메뉴), 타 기관 정보, 기관 설정 변경 탭 등은 보이지 않아야(hidden) 합니다. 직원 홈은 배정된 반을 중심으로 보여 주지만, **기관 안의 이용자·계획·기록은 배정과 무관하게 읽을 수 있습니다**(§1.1). 쓰기는 본인 기록만(작성 후 14일, 상태는 `pending_review`/`absent`)이고, 그 밖은 위임받은 메뉴에서만 합니다.
- 컴포넌트 레벨에서는 `useAuth` 훅 등에서 권한 상태를 받아 **조건부 렌더링** (`{isAdmin && <AdminButton />}`) 으로 접근을 막습니다.

#### 1.1 이용자 데이터의 읽기 단위는 **기관**이다 — 직원별 배정이 아니다 (결정, 2026-10-18)

`firestore.rules` 에서 `beneficiaries`·`beneficiaryMonthlyActivities`·`groups`·`classMatchings`·
`programs`·`activityPlans`·`activityRecords` 의 read 는 모두 `isOrgMember(orgId)` 다. 즉 **직원도
기관 전체 이용자와 그 계획·기록을 읽을 수 있다** — 배정 여부와 무관하다. 직원 홈의 같은 반 '타 직원'
기록·완료 표시(중복 작성 방지)가 이 전제 위에 있다. (진입 경로가 없던 주간활동 앱 잔재인 직원 월간
계획 탭 `ActivityPlanTab`·`/employee/plan` 과 직원 기록 탭 `ActivityRecordTab`·`/employee/record` 는
2026-10-18 삭제했다. 직원은 계획과 기록을 하루활동 화면에서 본다.)

이건 누락이 아니라 **의도된 설계**다. 2026-10-17 규칙 감사(기대 동작 표 7·17번)에서 이 문서의 예전
문장("자신이 배정된 당사자 목록과 본인의 계획/기록만 접근 가능")과 규칙이 반대라는 지적이 나와,
운영자 결정으로 확정한다(주간활동 앱 §1.3 과 같은 결정).

- **왜 기관 단위인가** — 방과후 기관은 직원 수가 적고, 반을 넘어 서로 도와야 할 때가 많다. 반 매칭
  (`classMatchings`)은 월 단위로 바뀌고 대체·교대가 잦아서, 배정된 사람만 읽게 하면 대신 들어간
  직원에게 그 이용자의 기록이 보이지 않는다.
- **`users` 와 다른 이유** — 동료의 이메일·전화, 직원 상태 로그(퇴사·휴직 사유)는 직원 업무에 필요 없어
  admin 으로 좁혔다. 이용자 정보는 반대로 업무 대상 그 자체다. 같은 원칙(최소권한)의 다른 적용이다.
- **사후 통제가 아직 없다** — 주간활동 앱은 이 결정을 접속기록(`accessLogs`, 누가 무엇을 열었는지)으로
  보완하지만, 방과후 앱에는 접속기록 기능이 없다. 도입 여부는 별도 결정이다.
- **쓰기는 좁다** — 직원은 본인 기록만 고칠 수 있고(14일 창), 관리자 확인(`completed`)·삭제·계획·이용자
  수정은 위임받은 메뉴(`canWriteMenu`)에서만 된다.

**되돌리려면(배정 기반으로 좁히려면) rules 한 줄로 안 된다.** `classMatchings`(월별 반↔담당 직원) →
반↔이용자는 다중 홉이고 월 스코프라 규칙에서 직접 못 탄다. 이용자 문서에 담당자 UID 를 비정규화하고
매칭 변경마다 동기화하는 트리거·백필이 필요하며(`assignedStaffUids` 는 지금 쓰이지 않는 필드다),
위 직원 화면들도 고쳐야 한다.

### 2. 백엔드(Firestore / Functions) 상 권한 검증 필수
- **프론트에서 버튼을 가렸다고 안전한 것이 아닙니다.** 누군가 API나 브라우저 콘솔에서 우회 요청할 수 있으므로, **Firebase Security Rules**와 **Cloud Functions** 내부 로직에서는 요청자의 Role과 `organizationId`를 반드시 재확인해야 합니다.
- Cloud Function 코드 예시 (2nd gen `onCall` — `request.auth` 사용, v1의 `context.auth` 아님):
  ```typescript
  import { onCall, HttpsError } from "firebase-functions/v2/https";

  export const someAdminAction = onCall({ region: "asia-northeast3" }, async (request) => {
      if (!request.auth) throw new HttpsError("unauthenticated", "인증이 필요합니다.");
      if (request.auth.token.role !== "admin" && request.auth.token.role !== "superAdmin") {
          throw new HttpsError("permission-denied", "관리자만 접근할 수 있습니다.");
      }
      // ...
  });
  ```
  (`role`/`orgId` Custom Claims는 `functions/src/triggers/setCustomClaims.ts`가 users 문서와 동기화한다.)

#### 2.1 superAdmin 은 기관 업무 데이터를 읽지 않는다 (결정 29-C, 2026-10-18)

`beneficiaries`·`hourHistories`·`beneficiaryMonthlyActivities`·`groups`·`classMatchings`·`programs`·
`activityPlans`·`activityRecords`·`voucherPayments`·`substituteStaff` 의 read 에는 `isSuperAdmin()` 이 없다.

- **왜** — superAdmin 화면(기관 관리·신청 심사·대시보드·피드백)은 이 데이터를 조회하지 않는다. 그런데 read 를
  열어 두면 플랫폼 운영자 토큰 하나로 전 기관 이용자의 장애유형·특이사항·활동 서술을 SDK 로 읽을 수 있다.
  방과후 앱에는 그 조회를 남길 접속기록도 없다. 필요 없는 권한이라 뺀다(주간활동 앱과 같은 결정).
- **테스트 기관은 그대로 된다** — 테스트 기관을 만들면 superAdmin 의 `users.organizationId` 가 그 기관이 되고
  claims `orgId` 가 따라가므로(`superAdminTestOrg.ts` → `setCustomClaims`) `isOrgMember` 로 읽힌다.
- **남는 것** — 기관 문서·멤버(`users`)·알림·피드백·신청서·통계(`stats`)·기관 설정 서브컬렉션은 superAdmin 이
  계속 읽는다(이번 결정 범위 밖). 업무 데이터 **쓰기**의 `isSuperAdmin()`(`canWriteMenu` 포함)도 그대로다.
- **장애 대응** — 앱(브라우저·SDK)으로는 기관 업무 데이터를 볼 수 없다. Admin SDK 스크립트(`scripts/`) 경로를 쓴다.
- 고정: `tests/firestore-rules/superAdminBusinessRead.test.ts`.

### 3. 방어적 코딩 (Defensive Coding)
- '권한이 없는 유저'가 해당 권한이 필요한 페이지 진입(직접 URL 타격 등) 시 에러 화면에서 무한 루프에 빠지거나 멈추지 않아야 합니다. 라우터 가드는 `src/components/auth/AuthGuard.tsx`가 담당합니다 — `App.tsx`에서 각 라우트를 `<AuthGuard allowedRoles={[...]}>`로 감싸며, 허용되지 않은 역할은 자신의 역할 대시보드(`/super-admin`·`/admin`·`/employee`)로 `<Navigate replace>` 처리됩니다. 비활성 계정·기관 삭제 등 차단 상태는 `BlockedScreen`으로 안내합니다.
- **라우트 진입 가드의 리다이렉트 ≠ 에러 catch의 리다이렉트** — 두 상황을 구분해야 합니다 ([AI_RULES.md](../../AI_RULES.md) Rule 2):
  - **라우트 진입 가드** (AuthGuard 렌더 시점): 권한 없는 URL 진입을 자기 대시보드로 돌려보내는 것은 정상적인 **내비게이션 제어**이며 허용됩니다.
  - **API/Firestore 에러 catch 블록** (`permission-denied`/401/403): 자동 리다이렉트·`signOut()` **금지**. 먼저 `getIdToken(true)`로 토큰 갱신을 시도하고, 실패하면 Toast로 안내한 뒤 사용자의 명시적 액션을 기다립니다. 상세: [handle-firebase-auth-stability 스킬](../skills/handle-firebase-auth-stability/SKILL.md)
