# Cloud Functions API 문서

> **최종 갱신일:** 2026-12-22 (정본은 `functions/src/index.ts`)
> **리전:** `asia-northeast3` (서울)
> **전역 설정:** `maxInstances: 50`, `memory: 256MiB`, `timeout: 120s`, `concurrency: 15`

---

## 목차

- [1. API (Callable / HTTP)](#1-api-callable--http) — 16개
- [2. Triggers (Firestore / Auth)](#2-triggers-firestore--auth) — 5개
- [3. Scheduler](#3-scheduler) — 10개
- [4. Utils (알림 및 공통 헬퍼)](#4-utils-알림-및-공통-헬퍼) — 5개
- [5. Caching](#5-caching) — 1개

**총 함수 수: 37개**

---

## 1. API (Callable / HTTP)

### 1.1 `ocrDocument`

| 항목 | 내용 |
|------|------|
| **타입** | `onCall` |
| **설명** | 비영리 증빙 서류를 AI로 OCR 처리하여 기관 정보를 추출 (Claude Opus → 실패 시 Gemini, `utils/aiClient.ts`) |
| **필수 파라미터** | `storagePath` (string) 또는 `imageBase64` (string) 중 하나 필수. 선택: `mimeType` (string) |
| **응답 형식** | `{ documentType, uniqueNumber, extractedName, nameMatch, address, aiVerified, documentCategory, entityType, raw }` (`utils/orgDocumentOcr.ts` 의 `OcrResult`) |
| **권한 요구사항** | 인증된 사용자 (로그인 필수) |
| **비고** | `memory: 512MiB`, `minInstances: 0`(상시 워밍 제거 — Cloud Run 비용 절감, 2026-07 재도입 금지), `concurrency: 5`, `enforceAppCheck: true`, secrets: `ANTHROPIC_API_KEY`·`GEMINI_API_KEY`. Rate Limit: 사용자당 분당 3회. 이미지 크기 최대 5MB |

---

### 1.2 `holidayProxy`

| 항목 | 내용 |
|------|------|
| **타입** | `onRequest` (HTTP, `createAuthenticatedProxy` 사용) |
| **설명** | 공공데이터 포털 공휴일 API 프록시 |
| **필수 파라미터** | Query: `solYear` (string, 필수), `numOfRows` (number, 선택, 기본값: 50) |
| **응답 형식** | 공공데이터 포털 API 원본 JSON 응답 |
| **권한 요구사항** | 인증된 사용자 (Firebase Auth 토큰 필수) |
| **비고** | CORS 허용 도메인 제한. IP 기반 Rate Limit 적용 (Remote Config에서 실시간 조회). params: `HOLIDAY_API_KEY` |

---

### 1.3 `disableUser`

| 항목 | 내용 |
|------|------|
| **타입** | `onCall` |
| **설명** | 직원 비활성화 (Soft Delete) — `users` 문서의 status를 `disabled`로 바꾸고 접근 권한을 회수 (Custom Claims 초기화 + refresh token 폐기 + Auth 계정 disable) |
| **필수 파라미터** | `uid` (string) — 비활성화할 대상 사용자 UID |
| **응답 형식** | `{ success: true }` |
| **권한 요구사항** | `admin` 또는 `superAdmin` (자기 자신 비활성화 불가, admin은 동일 기관 직원만 가능) |
| **비고** | `enforceAppCheck: true`. 교차 기관 검증 포함 |

---

### 1.4 `restoreUser`

| 항목 | 내용 |
|------|------|
| **타입** | `onCall` |
| **설명** | 비활성화된 계정을 복원 (Firebase Auth re-enable + Firestore 문서 재생성) |
| **필수 파라미터** | `email` (string), `organizationId` (string). 선택: `name` (string), `role` (string, `admin` 또는 `employee`만 허용) |
| **응답 형식** | `{ success: true, uid, name, email }` |
| **권한 요구사항** | `superAdmin` 전용 |
| **비고** | `enforceAppCheck: true`. 대상 기관이 `approved` 상태인지 검증. 권한 상승 방지 (superAdmin 역할로 복원 불가) |

---

### 1.5 `joinOrganization`

| 항목 | 내용 |
|------|------|
| **타입** | `onCall` |
| **설명** | 초대 코드로 기관 가입 — 트랜잭션으로 race condition 방지, Claims 즉시 설정 |
| **필수 파라미터** | `code` (string, 6자리 초대 코드) |
| **응답 형식** | `{ success: true, orgId, orgName, role }` |
| **권한 요구사항** | 인증된 사용자 (익명 사용자 차단, Google 계정 필수) |
| **비고** | `enforceAppCheck: true`. Rate Limit: 사용자당 시간당 5회 (브루트포스 방지). `preRegistered` 서브컬렉션 이메일 매칭. 첫 번째 가입자는 자동으로 `admin` 역할 배정 |

---

### 1.6 `askAI`

| 항목 | 내용 |
|------|------|
| **타입** | `onCall` |
| **설명** | AI 도우미 — FAQ + 사용 설명서 기반으로 사용자 질문에 답변 (Claude Haiku → 실패 시 Gemini flash-lite) |
| **필수 파라미터** | `question` (string, 최대 500자) |
| **응답 형식** | `{ answer: string }` |
| **권한 요구사항** | 인증된 사용자 (로그인 필수) |
| **비고** | `timeout: 45s`, `enforceAppCheck: true`, `cors: true`, secrets: `ANTHROPIC_API_KEY`·`GEMINI_API_KEY`. Rate Limit: 분당 5회 |

---

### 1.7 `submitOrgApplication`

| 항목 | 내용 |
|------|------|
| **타입** | `onCall` |
| **설명** | 기관 가입 신청서 및 비영리 증빙서류 업로드 + **증빙서류 사전 판별(접수 게이트)** (로그인 불요, 공개 엔드포인트) |
| **필수 파라미터** | `orgName` (string), `applicantName` (string), `applicantEmail` (string), `applicantPhone` (string, 휴대폰 번호만 — 010·011·016~019, 승인 알림톡 수신용), `imageBase64` (string), `imageMimeType` (string), `agreements` (`{ terms, privacy, termsVersion, privacyVersion }`). 선택: `message` (string) |
| **응답 형식** | `{ success: true, orgId, uniqueNumberImageUrl }` |
| **권한 요구사항** | **인증 불요** (공개 엔드포인트) |
| **비고** | `memory: 512MiB`, `timeout: 120s`, `enforceAppCheck: true`, secrets: `ANTHROPIC_API_KEY`·`GEMINI_API_KEY`. Rate Limit: 서류 판별 시간당 10회 + 실제 접수 시간당 3회(둘 다 이메일 기준). 파일 크기 5MB 제한. **업로드 전에 증빙서류를 OCR 로 판별**해(`utils/orgDocumentScreening.ts`) 비영리 증빙이 명백히 아니면 `failed-precondition` + `details.code`(`UNREADABLE`·`NOT_A_CERTIFICATE`·`NOT_ACCEPTED_TYPE`·`NO_IDENTIFIERS`·`FOR_PROFIT`)로 **접수를 거부**한다 — 이때 Storage 업로드·문서 생성 모두 하지 않는다. 판별이 애매하거나 OCR 이 실패하면 종전대로 접수(`pending`)되고, 판별 결과는 `aiVerifyDetail`·`screening` 에 기록돼 `autoApproveOrgApplication` 이 재사용한다(신청당 AI 호출 1회). **약관·개인정보 동의를 서버에서 검증**하고(`utils/legalConsent.ts`) 문서 버전과 서버 시각을 `consents` 필드에 기록한다 — 미동의는 `failed-precondition`, 구버전 문서 기준 동의도 거부(새로고침 유도) |

---

### 1.8 `submitPublicFeedback`

| 항목 | 내용 |
|------|------|
| **타입** | `onCall` |
| **설명** | 비로그인 사용자의 공개 문의/피드백 등록 |
| **필수 파라미터** | `userName` (string), `userEmail` (string), `message` (string) |
| **응답 형식** | `{ success: true }` |
| **권한 요구사항** | **인증 불요** (공개 엔드포인트) |
| **비고** | `timeout: 30s`, `enforceAppCheck: true`. Rate Limit: 동일 이메일로 시간당 5회. Firestore `feedbacks` 컬렉션에 `type: 'inquiry'`, `status: 'unread'`로 저장 |

---

### 1.9 `generateFeedbackDraft`

| 항목 | 내용 |
|------|------|
| **타입** | `onDocumentCreated` (Firestore 트리거) |
| **트리거 조건** | `feedbacks/{feedbackId}` 문서 생성 시 |
| **설명** | 의견 등록 시 AI 답변 초안 자동 생성 — FAQ 매칭 + 과거 답변 사례 참고. 디스코드 알림 동시 발송 |
| **필수 파라미터** | (트리거 — 파라미터 없음) |
| **응답 형식** | (반환값 없음, Firestore `feedbacks` 문서에 `aiDraft`, `aiMatchedFaqId`, `aiConfidence` 필드 업데이트) |
| **권한 요구사항** | (트리거 — 권한 검사 없음) |
| **비고** | `timeout: 120s`, `memory: 512MiB`, secrets: `ANTHROPIC_API_KEY`·`GEMINI_API_KEY` (Claude Sonnet → 실패 시 Gemini). 실패 시 기본 초안 저장. 첨부 이미지가 있으면 멀티모달 분석 |

---

### 1.10 `regenerateFeedbackDraft`

| 항목 | 내용 |
|------|------|
| **타입** | `onCall` |
| **설명** | 기존 피드백의 AI 답변 초안을 재생성 |
| **필수 파라미터** | `feedbackId` (string) |
| **응답 형식** | `{ success: true, faqId, confidence, draft }` |
| **권한 요구사항** | `superAdmin` 전용 |
| **비고** | `timeout: 120s`, `enforceAppCheck: true`, secrets: `ANTHROPIC_API_KEY`·`GEMINI_API_KEY` (Claude Sonnet → 실패 시 Gemini). 첨부 이미지 멀티모달 분석 포함 |

---

### 1.11 `createOrder`

| 항목 | 내용 |
|------|------|
| **타입** | `onCall` |
| **설명** | 결제 주문 사전 생성 — 서버에서 이용자 수 기반 금액 확정, `orders` 문서에 `PENDING` 상태로 기록 |
| **필수 파라미터** | (없음 — 서버에서 orgId 기반으로 자동 산정) |
| **응답 형식** | `{ orderId, amount, orderName, beneficiaryCount }` |
| **권한 요구사항** | `admin` 또는 `superAdmin` (기관 관리자만 결제 가능) |
| **비고** | `timeout: 30s`, `cors: true`. 금액은 서버에서만 산정 (클라이언트 입력 불신). orderId도 서버에서 생성 (위조 방지) |

---

### 1.12 `confirmPayment`

| 항목 | 내용 |
|------|------|
| **타입** | `onCall` |
| **설명** | 토스페이먼츠 결제 승인 — 주문 대조 + 금액 위변조 방지 + 중복 승인 방지 |
| **필수 파라미터** | `paymentKey` (string), `orderId` (string), `amount` (number, 0보다 큰 숫자) |
| **응답 형식** | `{ success: true, payment: { paymentKey, orderId, totalAmount, method, status } }` |
| **권한 요구사항** | 인증된 사용자 (본인 주문만 승인 가능) |
| **비고** | `timeout: 30s`, `cors: true`, secrets: `TOSS_SECRET_KEY`. 트랜잭션으로 `PENDING → PROCESSING → PAID` 상태 관리. 이미 PAID인 주문은 멱등 성공 응답. 만료 시간 검증 포함 |

---

### 1.13 `reactivateUser`

| 항목 | 내용 |
|------|------|
| **타입** | `onCall` |
| **설명** | 비활성화된 직원 재활성화 — Auth 계정 re-enable + Custom Claims 복원 + `users` 문서 `status: active` (`disableUser` 의 역동작) |
| **필수 파라미터** | `uid` (string) |
| **응답 형식** | `{ success: true }` |
| **권한 요구사항** | `admin` 또는 `superAdmin` (자기 자신 불가, admin은 동일 기관 직원만·superAdmin 계정 불가) |
| **비고** | `enforceAppCheck: true`. 삭제된 문서를 되살리는 `restoreUser`(superAdmin 전용)와 다르다 |

---

### 1.14 `regenerateInviteCode`

| 항목 | 내용 |
|------|------|
| **타입** | `onCall` |
| **설명** | 기관 초대코드 재발급 — 값은 서버가 CSPRNG 로 만들고 트랜잭션 안에서 중복을 확인 |
| **필수 파라미터** | (없음). 선택: `orgId` (string) |
| **응답 형식** | `{ inviteCode, inviteCodeIssuedAtMs }` |
| **권한 요구사항** | `admin`(자기 기관만) 또는 `superAdmin` |
| **비고** | `enforceAppCheck: true`. 사용자별 Rate Limit. `firestore.rules` 가 admin 의 `inviteCode` 직접 쓰기를 막으므로 재발급 경로는 이 함수뿐이다 |

---

### 1.15 `withdrawOrganization`

| 항목 | 내용 |
|------|------|
| **타입** | `onCall` |
| **설명** | 기관 자진 탈퇴 — `status: "withdrawn"` + 탈퇴 사유 + `deletedAt` 기록, 소속 직원 `users` 문서 삭제(superAdmin 제외). 승인된 기관만 가능. 30일 뒤 `autoPurgeOrgs` 가 영구 삭제 |
| **필수 파라미터** | `reason` (string). 선택: `reasonDetail` (string) |
| **응답 형식** | `{ success: true, orgId }` |
| **권한 요구사항** | `admin` 전용 (자기 기관만) |
| **비고** | `enforceAppCheck: true` |

---

### 1.16 `purgeOrganization`

| 항목 | 내용 |
|------|------|
| **타입** | `onCall` |
| **설명** | 기관 영구 삭제 — 기관의 모든 도메인 데이터까지 정리하고 소속 사용자 세션을 폐기 (`utils/purgeOrganizationData.ts`) |
| **필수 파라미터** | `orgId` (string) |
| **응답 형식** | `{ orgId, results }` |
| **권한 요구사항** | `superAdmin` 전용 |
| **비고** | `enforceAppCheck: true`, `memory: 512MiB`, `timeout: 540s`. 되돌릴 수 없다 |

---

## 2. Triggers (Firestore / Auth)

### 2.1 `setCustomClaims`

| 항목 | 내용 |
|------|------|
| **타입** | `onDocumentWritten` |
| **트리거 조건** | `users/{uid}` 문서 생성/수정/삭제 시 |
| **설명** | 사용자 문서 변경 시 Firebase Auth Custom Claims (`role`, `orgId`) 자동 동기화 |
| **응답 형식** | (반환값 없음) |
| **권한 요구사항** | (트리거 — 권한 검사 없음) |
| **비고** | 변경 전후 `role`, `orgId`가 동일하면 불필요한 업데이트 스킵. 문서 삭제 시 Claims 초기화. Auth 계정 없는 UID는 안전하게 스킵 |

---

### 2.2 `trackFirstEmployee`

| 항목 | 내용 |
|------|------|
| **타입** | `onDocumentCreated` |
| **트리거 조건** | `users/{uid}` 문서 생성 시 |
| **설명** | 기관의 첫 직원 등록 시점 자동 기록 — `firstEmployeeRegisteredAt` 및 `timeToFirstEmployeeDays` 산출 |
| **응답 형식** | (반환값 없음) |
| **권한 요구사항** | (트리거 — 권한 검사 없음) |
| **비고** | `superAdmin` 역할은 스킵. 이미 첫 직원이 기록된 기관은 스킵. 승인일(approvedAt) 기준 소요일 계산 |

---

### 2.3 ~~`onUserDelete`~~ (삭제됨 — 2026-12)

1세대 Auth 트리거(`auth.user().onDelete`)였다. 1세대 함수는 Node 24 런타임을 지원하지 않고 2세대에는 계정 삭제 이벤트가 없어, Functions 를 Node 24 로 올리면서 스케줄러 [`anonymizeDeletedAuthUsers`](#36-anonymizedeletedauthusers)로 바꿨다.

---

### 2.4 `notifyRoleChange`

| 항목 | 내용 |
|------|------|
| **타입** | `onDocumentWritten` (v2) |
| **트리거 조건** | `users/{uid}` 문서 변경 시 |
| **설명** | superAdmin 권한 부여 시 디스코드 보안 알림 발송 |
| **응답 형식** | (반환값 없음) |
| **권한 요구사항** | (트리거 — 권한 검사 없음) |
| **비고** | 기존 역할이 `superAdmin`이 아닌 사용자가 `superAdmin`으로 변경될 때만 알림 발송. 디스코드 웹훅으로 치명적 권한 변경 경고 전송 |

---

### 2.5 `cleanupUserReferences`

| 항목 | 내용 |
|------|------|
| **타입** | `onDocumentDeleted` |
| **트리거 조건** | `users/{uid}` 문서 삭제 시 |
| **설명** | 삭제된 직원을 가리키던 `classMatchings.staffId`·`staffIds`, `beneficiaries.assignedStaffUids` 정리 |
| **응답 형식** | (반환값 없음) |
| **권한 요구사항** | (트리거 — 권한 검사 없음) |
| **비고** | `superAdmin` 문서는 스킵. 본체는 `utils/userReferenceCleanup.ts` |

---

### 2.6 `autoApproveOrgApplication`

| 항목 | 내용 |
|------|------|
| **타입** | `onDocumentCreated` |
| **트리거 조건** | `organizations/{orgId}` 문서 생성 시 |
| **설명** | 증빙서류 판별 결과가 엄격한 조건을 모두 만족할 때만 기관을 자동 승인 — 하나라도 어긋나면 `pending` 으로 남겨 superAdmin 이 검토 (자동 거절 없음) |
| **응답 형식** | (반환값 없음) |
| **권한 요구사항** | (트리거 — 권한 검사 없음) |
| **비고** | `memory: 512MiB`, `timeout: 120s`, secrets: `ANTHROPIC_API_KEY`·`GEMINI_API_KEY`·`GMAIL_APP_PASSWORD`·`ALIMTALK_PROXY_TOKEN`. 승인은 트랜잭션에서 확정. 조건 완화 금지 — do-not-reintroduce R18 |

---

## 3. Scheduler

### 3.1 `syncHolidaysScheduled`

| 항목 | 내용 |
|------|------|
| **타입** | `onSchedule` |
| **스케줄** | `30 10 * * *` — 매일 오전 10시 30분 (KST) |
| **설명** | 공공데이터 포털 공휴일 정보를 가져와 Firestore `system/holidays` 문서에 캐싱 (현재 연도 + 내년) |
| **응답 형식** | (반환값 없음) |
| **권한 요구사항** | (스케줄러 — 권한 검사 없음) |
| **비고** | `retryCount: 3`, `timeout: 60s`. params: `HOLIDAY_API_KEY`. 임시공휴일 대응을 위해 매일 갱신. 예전 월요일 06:00 실행은 포털 새벽 무응답으로 3주 연속 실패해 낮 시간으로 옮겼다(2026-12) |

---

### 3.2 `backupFirestore`

| 항목 | 내용 |
|------|------|
| **타입** | `onSchedule` |
| **스케줄** | `0 3 * * 0` — 매주 일요일 새벽 3시 (KST; `timeZone: Asia/Seoul` 이라 cron 도 KST 기준) |
| **설명** | Firestore 전체 컬렉션 자동 백업 — Cloud Storage에 날짜별 저장 |
| **응답 형식** | (반환값 없음) |
| **권한 요구사항** | (스케줄러 — 권한 검사 없음) |
| **비고** | `retryCount: 1`. `@google-cloud/firestore` FirestoreAdminClient 사용. 백업 경로: `gs://{기본 버킷}/backups/firestore/{yyyy-mm-dd}` (기본 버킷 = `FIREBASE_CONFIG.storageBucket`, 날짜는 KST). 실패 시 ERROR 로그 → Sentry·Discord 알림. 필요 IAM·복구 절차는 `OPERATIONS.md` §4.2 |

---

### 3.3 `autoPurgeOrgs`

| 항목 | 내용 |
|------|------|
| **타입** | `onSchedule` |
| **스케줄** | `0 4 * * 0` — 매주 일요일 새벽 4시 (KST; 03:00 백업 1시간 뒤) |
| **설명** | Soft-deleted 기관을 삭제 후 30일 경과 시 영구 삭제 (소속 사용자 문서 포함) |
| **응답 형식** | (반환값 없음) |
| **권한 요구사항** | (스케줄러 — 권한 검사 없음) |
| **비고** | `retryCount: 1`. `status: "deleted"`(운영자 삭제) 또는 `"withdrawn"`(자진 탈퇴) + `deletedAt ≤ 30일 전`인 기관 대상. 배치 삭제 처리 |

---

### 3.4 `cleanupCertificateImages`

| 항목 | 내용 |
|------|------|
| **타입** | `onSchedule` |
| **스케줄** | `45 4 * * *` — 매일 새벽 4시 45분 (KST; `timeZone: Asia/Seoul` 이라 cron 도 KST 기준. 일요일 `autoPurgeOrgs` 04:00 과 겹치지 않게 04:45) |
| **설명** | 승인 후 30일 경과한 기관의 고유번호증 사본을 Storage에서 삭제하고 Firestore URL 필드 초기화 |
| **응답 형식** | (반환값 없음) |
| **권한 요구사항** | (스케줄러 — 권한 검사 없음) |
| **비고** | `retryCount: 1`. jpg/pdf 확장자 모두 삭제 시도. 개인정보 보호 목적 (증빙서류 자동 파기) |

#### `cleanupOrphanFeedbackImages`

| 항목 | 내용 |
|------|------|
| **타입** | `onSchedule` |
| **스케줄** | `15 5 * * *` — 매일 05:15 (KST) |
| **설명** | 어느 건의(`feedbacks`) 문서에도 붙지 않았고 올라온 지 24시간이 지난 `feedbacks/` 이미지를 Storage 에서 삭제 (2026-12 보안 점검 — 업로드만 반복하는 저장 공간 남용·파일 호스팅 방지) |
| **응답 형식** | (반환값 없음) |
| **권한 요구사항** | (스케줄러 — 권한 검사 없음) |
| **비고** | `retryCount: 0`. 한 번에 최대 500개. 만든 시각을 모르는 파일은 남긴다 |

---

### 3.5 `computeDashboardStats`

| 항목 | 내용 |
|------|------|
| **타입** | `onSchedule` |
| **스케줄** | `every 6 hours` — 6시간마다 (빈도 상향 금지 — do-not-reintroduce R8) |
| **설명** | 대시보드 통계 배치 계산 — `computeAllDashboardStats()` 로직 위임 |
| **응답 형식** | (반환값 없음) |
| **권한 요구사항** | (스케줄러 — 권한 검사 없음) |
| **비고** | `retryCount: 1`, `memory: 512MiB`, `timeout: 300s`. 실제 로직은 `caching/computeDashboardStats.ts`에 구현 |

---

### 3.6 `anonymizeDeletedAuthUsers`

| 항목 | 내용 |
|------|------|
| **타입** | `onSchedule` |
| **스케줄** | `40 3 * * *` — 매일 새벽 3시 40분 (KST) |
| **설명** | Firebase Auth 계정이 삭제된 사용자의 `users/{uid}` 문서를 익명화 (개인정보 삭제). 예전 `onUserDelete` 트리거를 대체 |
| **응답 형식** | (반환값 없음) |
| **권한 요구사항** | (스케줄러 — 권한 검사 없음) |
| **비고** | `deletedAt` 이 없는 문서의 uid 를 Auth 에 100개씩 대조해 없는 계정만 익명화(이름·이메일·전화 마스킹, `status: 'disabled'`, `role`/`organizationId` null, `deletedAt` 기록). 계정 삭제 후 최대 하루 걸린다. Auth 에 없는 계정이 대상의 절반과 10건을 모두 넘으면 아무것도 바꾸지 않고 ERROR 로 멈춘다. 로직은 `utils/anonymizeDeletedUser.ts` |

---

### 3.7 `auditOrphanReferences`

| 항목 | 내용 |
|------|------|
| **타입** | `onSchedule` |
| **스케줄** | `0 5 * * 2` — 매주 화요일 새벽 5시 (KST) |
| **설명** | 승인된 기관에서 삭제된 이용자를 가리키는 고아 참조를 찾아 Discord 로 알림 (쓰기 없음) |
| **응답 형식** | (반환값 없음) |
| **권한 요구사항** | (스케줄러 — 권한 검사 없음) |
| **비고** | `retryCount: 0`, `memory: 512MiB`, `timeout: 540s`. 참조 컬렉션을 전량 스캔하므로 읽은 문서 수를 로그에 남긴다 |

---

### 3.8 `cleanupRateLimits`

| 항목 | 내용 |
|------|------|
| **타입** | `onSchedule` |
| **스케줄** | `30 4 * * *` — 매일 새벽 4시 30분 (KST) |
| **설명** | 만료된 `_rateLimits` 문서 정리 |
| **응답 형식** | (반환값 없음) |
| **권한 요구사항** | (스케줄러 — 권한 검사 없음) |
| **비고** | `retryCount: 0` |

---

### 3.9 `reconcileRevokedAccess`

| 항목 | 내용 |
|------|------|
| **타입** | `onSchedule` |
| **스케줄** | `20 3 * * *` — 매일 새벽 3시 20분 (KST) |
| **설명** | `status` 가 `disabled`·`resigned` 인 계정이 실제로 잠겨 있는지 대조하고, 살아 있으면 잠근다 |
| **응답 형식** | (반환값 없음) |
| **권한 요구사항** | (스케줄러 — 권한 검사 없음) |
| **비고** | `retryCount: 0`. 이미 잠긴 계정은 건너뛰므로 다시 돌려도 결과가 같다 |

---

## 4. Utils (알림 및 공통 헬퍼)

### 4.1 `sendAdminNotice`

| 항목 | 내용 |
|------|------|
| **타입** | `onCall` |
| **설명** | 기관 소속 사용자가 전체 소속원에게 공지사항 전송 (FCM 푸시 + 앱 내 알림) |
| **필수 파라미터** | `orgId` (string), `title` (string), `message` (string) |
| **응답 형식** | `{ success: true }` |
| **권한 요구사항** | `superAdmin`, `admin`, 또는 `employee` (기관 소속 사용자, 자기 기관에만 전송 가능) |
| **비고** | `enforceAppCheck: true`. Rate Limit: 사용자당 시간당 20회 |

---

### 4.2 `sendApprovalEmail`

| 항목 | 내용 |
|------|------|
| **타입** | `onCall` |
| **설명** | 기관 승인 시 신청자에게 초대 코드가 포함된 승인 이메일 발송 (Gmail SMTP) |
| **필수 파라미터** | `recipientEmail` (string), `orgName` (string), `inviteCode` (string). 선택: `applicantName` (string) |
| **응답 형식** | `{ success: true }` |
| **권한 요구사항** | `superAdmin` 전용 |
| **비고** | secrets: `GMAIL_APP_PASSWORD`. Rate Limit 적용. HTML 이메일 템플릿 포함 |

---

### 4.3 `sendManualApprovalAlimtalk`

| 항목 | 내용 |
|------|------|
| **타입** | `onCall` |
| **설명** | 수동 승인 시 신청자에게 알림톡 발송, 실패 시 이메일 폴백 |
| **필수 파라미터** | `orgId` (string) |
| **응답 형식** | `{ success: boolean, message: string, fallbackUsed?: "email" }` |
| **권한 요구사항** | `superAdmin` 전용 |
| **비고** | secrets: `ALIMTALK_PROXY_TOKEN`, `GMAIL_APP_PASSWORD`. 알림톡 실패 시 신청자 이메일로 폴백 발송. Sentry 경고 로깅 포함 |

---

### 4.4 `notifyNewApplication`

| 항목 | 내용 |
|------|------|
| **타입** | `onDocumentWritten` (Firestore 트리거) |
| **트리거 조건** | `organizations/{orgId}` 문서 생성/수정 시 |
| **설명** | 기관 상태 변경에 따른 알림 — 신규 신청(pending), 보류/거절(rejected), 승인(approved) |
| **응답 형식** | (반환값 없음) |
| **권한 요구사항** | (트리거 — 권한 검사 없음) |
| **비고** | secrets: `GMAIL_APP_PASSWORD`. 신규 신청 시: 슈퍼관리자에게 이메일 + 디스코드 알림. 거절/승인 시: 디스코드 알림만 발송. 수신 이메일은 환경변수 `NEW_ORG_ALERT_EMAIL`로 설정 |

---

### 4.5 `sendFeedbackReply`

| 항목 | 내용 |
|------|------|
| **타입** | `onCall` |
| **설명** | 슈퍼관리자가 피드백에 답변 발송 — Firestore 저장 후, 로그인 사용자 건의는 FCM 푸시(마크다운 기호를 걷은 평문 80자) + 앱 내 알림(원문), 비로그인 공개 문의(`authorUid: "public-inquiry"`)는 문의 때 남긴 이메일로 답변 메일(마크다운 → 이스케이프된 HTML, 문의 본문은 싣지 않음) |
| **필수 파라미터** | `feedbackId` (string), `replyText` (string, 마크다운) |
| **응답 형식** | `{ success: true }` — 공개 문의는 `{ success: true, emailSent: boolean }` |
| **권한 요구사항** | `superAdmin` 전용 |
| **비고** | `timeout: 30s`, `enforceAppCheck: true`, `secrets: [GMAIL_APP_PASSWORD]`. 이미 답변 완료(resolved)된 의견은 중복 발송 차단. 메일 실패는 던지지 않고 `emailSent: false` 로 알린다(운영자 화면이 직접 연락 안내) |

---

## 5. Caching

### 5.1 `refreshDashboardStats`

| 항목 | 내용 |
|------|------|
| **타입** | `onCall` |
| **설명** | 대시보드 통계 수동 즉시 갱신 — 배포 직후 초기 시딩 또는 대량 작업 후 즉시 반영 |
| **필수 파라미터** | (없음) |
| **응답 형식** | `{ success: true }` |
| **권한 요구사항** | `superAdmin` 전용 |
| **비고** | `timeout: 300s`, `memory: 512MiB`. 실제 로직은 `computeAllDashboardStats()` 호출 |

---

## 부록: Secrets 요약

| Secret 이름 | 사용 함수 |
|-------------|----------|
| `ANTHROPIC_API_KEY` | `ocrDocument`, `submitOrgApplication`, `autoApproveOrgApplication`, `askAI`, `generateFeedbackDraft`, `regenerateFeedbackDraft` (생성형 AI 주 공급자) |
| `GEMINI_API_KEY` | 위와 같은 6개 함수 (Claude 실패 시 대체) |
| `TOSS_SECRET_KEY` | `confirmPayment` |
| `ALIMTALK_PROXY_TOKEN` | `sendManualApprovalAlimtalk`, `autoApproveOrgApplication` |
| `GMAIL_APP_PASSWORD` | `sendApprovalEmail`, `sendManualApprovalAlimtalk`, `notifyNewApplication`, `sendFeedbackReply`, `autoApproveOrgApplication` |
| `HOLIDAY_API_KEY` (params) | `holidayProxy`, `syncHolidaysScheduled` |

## 부록: 권한 요구사항 요약

| 권한 | 함수 |
|------|------|
| **인증 불요** (공개) | `submitOrgApplication`, `submitPublicFeedback` |
| **인증 필수** (로그인만) | `ocrDocument`, `holidayProxy`, `joinOrganization`, `askAI`, `confirmPayment` |
| **admin 전용** | `withdrawOrganization` |
| **admin / superAdmin** | `disableUser`, `reactivateUser`, `regenerateInviteCode`, `createOrder` |
| **superAdmin 전용** | `restoreUser`, `purgeOrganization`, `regenerateFeedbackDraft`, `sendApprovalEmail`, `sendManualApprovalAlimtalk`, `sendFeedbackReply`, `refreshDashboardStats` |
| **기관 소속 사용자** | `sendAdminNotice` |
| **트리거 (권한 없음)** | `setCustomClaims`, `trackFirstEmployee`, `notifyRoleChange`, `generateFeedbackDraft`, `notifyNewApplication`, `cleanupUserReferences`, `autoApproveOrgApplication` |
| **스케줄러 (권한 없음)** | `syncHolidaysScheduled`, `backupFirestore`, `autoPurgeOrgs`, `cleanupCertificateImages`, `cleanupOrphanFeedbackImages`, `computeDashboardStats`, `anonymizeDeletedAuthUsers`, `auditOrphanReferences`, `cleanupRateLimits`, `reconcileRevokedAccess` |
