---
description: 과거 장애·비용 사고로 제거된 것들의 재도입 금지 목록. 리팩토링·의존성 정리·"기능 복구" 요청 시 반드시 대조한다.
---

# ⛔ 재도입 금지 목록 (Do Not Reintroduce)

과거에 실제 장애·비용 폭증·보안 문제를 일으켜 **의도적으로 제거된 것들**의 목록이다.
리팩토링 중 "빠진 것 같은 코드"를 복원하거나, 라이브러리를 업그레이드·추가하거나,
사용자가 "예전의 그 기능 다시 만들어줘"라고 요청할 때 **이 표를 먼저 대조한다**.

> 실제 사례: 2026-07 광범위 리팩터 커밋이 아래 4번(`minInstances: 1`)을 "정리" 명목으로
> 재도입해 Cloud Run 상시 워밍 비용이 되살아난 적이 있다. 제거된 코드는 버그가 아니라 결정이다.

| # | 재도입 금지 항목 | 제거 시점·사유 | 대안 / 증거 위치 |
|---|----------------|---------------|-----------------|
| R1 | **html2canvas / html2pdf.js 등 DOM 캡처 PDF 다운로드** | 2026-06-27 제거 — 비트맵 PDF가 수십 MB로 비대, oklch 색·rowSpan 잘림 | 네이티브 인쇄(`window.print()` + `PrintViewShell.tsx`). "PDF 다운로드" 요청은 인쇄 대화상자의 "PDF로 저장"으로 안내 → [add-print-view](../skills/add-print-view/SKILL.md) |
| R2 | **vite-plugin-pwa `includeAssets` 옵션** | 2026-06-12 SW 평가 실패 장애 — `globPatterns`와 중복 프리캐시 리비전 생성 | `globPatterns`가 이미 svg·png를 프리캐시함 (`vite.config.js` 주석 참고). 빌드 후처리 플러그인 추가 시 `dist/sw.js`의 중복 항목 검사 |
| R3 | **Firestore 강제 롱 폴링** (`experimentalForceLongPolling`) | 2026-06-11 제거 — WebChannel 정상 환경에서 불필요한 성능 저하 | 기본 자동 감지 사용. 특정 네트워크 이슈는 개별 진단 후 처리 |
| R4 | **`ocrDocument`의 `minInstances: 1`** | 2026-06-27 제거 — 상시 워밍 512MiB 인스턴스가 월 청구액의 87.5% 차지 | `minInstances: 0` 유지 (`functions/src/api/ocrDocument.ts` 주석). OCR 첫 호출 콜드스타트 2~4초는 허용된 트레이드오프 |
| R5 | **`functions/`의 firebase-admin v14 업그레이드** | firebase-functions peer가 `^11\|\|^12\|\|^13`까지만 지원 | functions는 ^13 유지. **root(devDependencies)는 14 가능** (peer 충돌 없음, 이미 14.1) |
| R6 | **원본 `xlsx` 패키지** | SheetJS가 npm 발행 중단 — 보안 패치 없음 | 패치된 미러 `@e965/xlsx` 사용 (API 동일). 신규 import도 미러로 |
| R7 | **functions에 `googleapis` 추가** | 미사용으로 제거됨 (전이 취약점·번들 비대) | 필요한 개별 `@google-cloud/*` 클라이언트만 추가 |
| R8 | **`computeDashboardStats` 스케줄 빈도 상향** (시간당 등) | 시간당 대시보드 풀스캔이 Firestore 읽기 폭증 주범 → `every 6 hours`로 완화 (`computeDashboardStatsScheduler.ts`) | 현행 스케줄 유지. 실시간성이 필요하면 델타 캐시 방식으로 설계 |
| R9 | **자체 구현 오프라인 쓰기 큐** | 2026-06-06 죽은 큐(`offlineSync.ts` 등) 제거 — 실사용 경로 없음 | Firestore 네이티브 오프라인 퍼시스턴스 + `useRetry().runWithRetry` + `OfflineBanner` 유지 |
| R10 | **미활성 기관 리마인드 발송** (`sendInactiveOrgAlimtalkScheduled` 스케줄러, `sendBulkReminder` onCall, `sendReminderAlimtalk` 헬퍼) | 2026-07-28 제거 — **유료 전환으로 전제가 사라짐.** 무료 시절엔 "승인만 받고 안 쓰는 기관"에게 사용을 권할 이유가 있었지만, 유료 프로그램에서는 미사용이 기관 측 손해이지 서비스가 재촉할 사안이 아니다. 방과후용 리마인드 알림톡 템플릿도 등록하지 않기로 했다(주간활동 템플릿 `UH_3883` 을 그대로 두면 발송이 반려됨) | 리마인드 필요가 다시 생기면 알림톡이 아니라 이메일(`sendApprovalEmailHelper` 패턴)로 검토. 스케줄러가 남긴 `system/alimtalkLogs/inactiveOrg/*` 문서는 과거 발송 이력이라 삭제하지 않았다 |
| R11 | **활동지원 잔재: 132/176시간 배정 select · 시비(시 추가급여) 설정 진입점** | 2026-07-30 제거 — 이 앱은 활동지원에서 출발했지만 **방과후활동서비스에는 시비 제도가 없고 월 배정시간은 66시간 단일 기준**이다. 132/176 고정 select 탓에 전 당사자가 132로 등록됐고, 기록지 서식의 `■ 월 132시간 / □ 월 176시간` 이중 체크박스는 66시간에서 양쪽 모두 빈 칸으로 출력됐다 | 배정시간은 자유 입력(number) + 기관 설정 `organization.defaultAllottedHours`(폴백 `DEFAULT_ALLOTTED_HOURS` = 66, `src/schemas/beneficiary.ts`)가 신규 등록 초기값. 서식은 `■ 월 {allottedHours}시간` 단일 행. **시비 계산·저장 코드는 삭제하지 않고 진입점만 제거**했다(`cityHoursSettings`·`cityGroupTypeSettings`·`computeCityReportData`·`cityActivityRecordExcel` 은 살아 있으나 설정 UI가 없어 도달 불가) — 되살리려면 제도부터 확인할 것. 배경: [ADR-0007](../../docs/decisions/0007-after-school-allotted-hours.md) |
| R12 | **클라이언트의 `organizations` 문서 생성** (`allow create` 를 로그인 사용자에게 여는 것, 일반 화면의 `addDoc(organizations)`) | 2026-10-07 닫음 — 예전 규칙은 `name`·`applicantUid` 만 검사해, 아무 로그인 사용자가 `status:'approved'`+임의 `inviteCode` 문서를 만든 뒤 `joinOrganization` 으로 **미승인 기관의 admin** 이 되거나, 위조 `aiVerifyDetail` 로 자동 승인을 통과해 문서의 임의 전화번호로 **공식 승인 알림톡**을 보내게 하거나, 생성마다 `notifyNewApplication`(Discord·운영자 Gmail)을 App Check·레이트리밋 없이 발화시킬 수 있었다 | 기관 신청은 `submitOrgApplication` 콜러블(Admin SDK)만 만든다. 규칙은 `allow create: if isSuperAdmin()`(테스트 기관 `createOrganizationAsSuperAdmin` 용). `autoApproveOrgApplication` 은 문서의 `aiVerifyDetail` 을 믿지 않고 항상 서버 OCR, 증빙 경로는 자기 기관 폴더만. `notifyNewApplication` 의 반려·승인 알림은 상태 **전이**에서만 → [organizations.test.ts](../../tests/firestore-rules/organizations.test.ts) · [autoApproveOrgApplication.test.ts](../../functions/src/__tests__/autoApproveOrgApplication.test.ts) |
| R13 | **클라이언트에서 `inviteCode` 쓰기·생성** (`updateDoc(org, { inviteCode })`, `Math.random()` 기반 `generateInviteCode()`) | 2026-10-07 제거 — 초대코드는 '아는 사람은 그 기관 멤버가 되는' 단일 자격증명이다. admin 이 값을 정할 수 있으면 다른 기관 코드와 같은 값으로 바꿔 그 기관에 가입하려던 직원을 자기 기관으로 끌어올 수 있었고(`joinOrganization` 이 `limit(1)`), `Math.random()` 은 예측 가능하며 중복 검사도 없었다 | 발급은 서버만 — `functions/src/utils/inviteCode.ts`(`crypto.randomInt` + 트랜잭션 안 중복 확인)를 `regenerateInviteCode` 콜러블·`autoApproveOrgApplication` 이 쓴다. 규칙이 admin 의 `inviteCode`·`inviteCodeIssuedAt` 쓰기를 막고, `joinOrganization` 은 같은 코드의 승인 기관이 2곳 이상이면 가입을 거부한다 → [organizations.test.ts](../../tests/firestore-rules/organizations.test.ts) · [joinOrganizationInviteCode.test.ts](../../functions/src/__tests__/joinOrganizationInviteCode.test.ts) |
| R14 | **`storage.rules` 의 `organizations/{orgId}/**` 클라이언트 쓰기·신청자 fallback** | 2026-10-07 닫음 — 직원이 OCR 심사 근거인 고유번호증을 덮어쓸 수 있었고, `applicantUid == uid` fallback 은 실제 신청(`applicantUid:'anonymous-app'`)에서 참이 된 적이 없이 위조 기관 문서로 **파일 호스팅**에 악용될 수 있었다 | `allow write: if false` — 쓰기는 `submitOrgApplication`·`cleanupCertificateImages`·`purgeOrganizationData`(모두 Admin SDK)뿐. 클라이언트 정상 업로드 경로가 없다 → [storage.test.ts](../../tests/firestore-rules/storage.test.ts) (`test:rules:ci` 가 storage 에뮬레이터도 띄운다) |
| R15 | **바우처 취소 행 '짝짓기'·'부호 반전'** (승인취소·매입취소를 같은 시간의 정상결제와 짝지어 둘 다 지우기, 취소 행 금액·시간을 −로 빼기) 와 **중복 확인 없는 voucherPayments 저장 경로** | 2026-10-09 제거 — 운영 데이터상 취소 행은 별도 차감 행이 아니라 **원결제 행 자체**(양수, 결제구분만 취소)이고 재결제는 뒤에 별도 정상/소급결제 행으로 온다. 짝짓기는 같은 시간으로 다시 결제한 소급결제까지 지워 거짓 '결제누락'을 냈고(3/28 승인취소 480분 + 소급결제 480분 → 0분), 부호 반전은 통계에서 0시간·0원으로 두 번 차감했다. 같은 엑셀을 주간활동 앱에선 다시 올려 한 달 합계가 정확히 두 배가 된 사고가 있었다 | 취소 행은 **제외만** — 합산은 `voucherContribution`/`sumVoucherContribution`(`src/utils/voucherPaymentRules.ts`) 하나만 쓴다(통계·검수·활동기록 모달·업로드 카드). 저장은 `saveVoucherRows` 하나(저장 직전 `planVoucherUpload` 로 지문 중복 확인). 근거: [ADR-0011](../../docs/decisions/0011-voucher-cancel-exclude-and-upload-dedupe.md) · [voucherPaymentRules.test.ts](../../src/__tests__/utils/voucherPaymentRules.test.ts) |
| R16 | **`react-hot-toast`** (설치·import·`<Toaster />` 추가로 '토스트 복구') | 2026-11 제거 — `<Toaster />`가 한 번도 마운트되지 않은 채 31개 파일(공통 `captureError` 포함)이 `toast.success/error`를 호출해, 저장·실패·네트워크 알림 150여 곳이 **화면에 전혀 나오지 않았다**. 테스트는 모듈을 목으로 바꿔 발각되지 않았다. 토스트 UI가 둘이 되면 위치·스타일·스크린리더 영역도 둘로 갈린다 | 화면 표시는 `useToastStore` + `ToastProviderWrapper`(appEntry·lightEntry 양쪽 마운트) 하나. 컴포넌트는 `useToast()`, React 밖은 `src/lib/toast`(`{ id }` 옵션으로 같은 알림 교체). ESLint `no-restricted-imports`가 `react-hot-toast` import를 막는다 |
| R17 | **`notifications` 클라이언트 생성을 기관 멤버에게 여는 것** (같은 기관 수신자 검증·`senderUid` 고정만으로 허용) | 2026-12-13 닫음(보안 점검) — `type`·`title`·`message` 가 자유라, 직원이 관리자에게 `type:'feedback_reply'` 로 '운영팀 답변'처럼 보이는 알림을 꾸며 마크다운 링크(보이는 글자는 진짜 앱 주소, 실제 주소는 낚시 페이지)를 누르게 할 수 있었다. 알림 화면은 보낸 사람을 보여 주지 않는다 | 클라이언트 생성은 `isSuperAdmin()` 만(신청 관리 화면). 기관 안 공지는 `sendAdminNotice` 콜러블, 그 밖의 알림은 Cloud Functions(Admin SDK) → [notifications.test.ts](../../tests/firestore-rules/notifications.test.ts) |
| R18 | **자동 승인 판정 완화** — 신청자가 쓴 기관명을 비영리 키워드 점수에 넣기, 기관명 '양방향 부분일치', 사업자번호 형식·검증숫자 생략 | 2026-12-13 막음(보안 점검) — 신청명에 '사회복지법인 사단법인 비영리…' 를 덧붙이면 **영리 회사 사업자등록증으로도** 운영자 확인 없이 자동 승인돼 신청자가 admin 이 되고, 검증하지 않은 번호로 공식 승인 알림톡이 나갔다 | 자동 승인은 `autoApprovalBlocker`(서류상 기관명만으로 점수, 신청명을 덧붙여 늘린 경우 불일치, 번호 검증숫자·가운데 두 자리 80/82/83/89)만 통과해야 한다. 접수 게이트(`screenOrgDocument`)는 정상 기관을 막지 않으려고 느슨하게 둔 별개 판정이다. 도용·정교한 위조 서류는 못 막는다(운영 결정: 자동 승인 유지) → [autoApproveOrgApplication.test.ts](../../functions/src/__tests__/autoApproveOrgApplication.test.ts) |
| R19 | **Sentry 에 Firestore 문서 원문 보내기** (`captureError(…, { rawData })`, `extra: { input }`, 운영 빌드의 `console.warn(…, input)`) | 2026-12-13 제거(보안 점검) — 형식이 어긋난 이용자 문서의 생년월일·장애 정보·메모가 외부 오류 수집 서비스에 그대로 쌓였다(콘솔 로그도 Sentry 이동 기록으로 올라간다) | `src/schemas/common.ts` 의 `summarizeZodIssues`(필드 경로·오류 종류)와 필드 이름·문서 경로만 보낸다. 원문은 문서 경로로 콘솔에서 연다 → [common.test.ts](../../src/__tests__/schemas/common.test.ts) |
| R20 | **결제 실패 화면에 주소창 `message` 그대로 표시** | 2026-12-13 제거(보안 점검) — 누구나 "아래 계좌로 직접 입금하세요" 같은 문구를 넣은 링크로 우리 앱 화면에 띄울 수 있었고, `%` 하나로 `decodeURIComponent` 가 터졌다 | 오류 코드별로 정해 둔 문구만(`paymentFailMessages.ts`) → [PaymentFailMessage.test.tsx](../../src/__tests__/components/PaymentFailMessage.test.tsx) |

---

## 운영 원칙

- **항목 추가**: 장애·비용·보안 사고로 무언가를 제거했다면, 같은 커밋/PR에서 이 표에 행을 추가한다.
  가능하면 제거 지점 코드에도 한 줄 주석을 남긴다 (R2·R4처럼 — 표와 코드 주석 이중 방어).
- **항목 해제**: 전제가 바뀌어 재도입이 정당해지면(예: 업스트림 peer 지원 추가) 행을 삭제하지 말고
  ~~취소선~~ + 해제 사유·날짜를 남긴 뒤 다음 정리 때 제거한다.
- 이 목록은 [agents.md §1 Don'ts](../agents.md)의 연장이며, 충돌 해소 시 같은 우선순위 체계를 따른다.
