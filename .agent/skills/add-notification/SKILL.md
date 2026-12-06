---
name: add-notification
description: 새 알림 유형을 추가하거나 알림 기능(앱 내 알림 + FCM 푸시)을 확장할 때 사용하는 엔드투엔드 가이드 (트리거/콜러블 → notifications 문서 → 푸시 발송 → 종 UI 표시)
---

# 알림(앱 내 + FCM 푸시) 추가 스킬

사용자 알림은 **두 채널이 한 쌍**으로 동작한다:

| 채널 | 저장/전달 | 발송 헬퍼 | 표시 |
|---|---|---|---|
| 앱 내 알림 | Firestore `notifications` 컬렉션 | `createInAppNotification` / `createInAppNotificationForOrg` | `NotificationBell` 드롭다운 (읽음/삭제 관리) |
| FCM 푸시 | `users/{uid}.fcmToken` 으로 즉시 발송 | `sendPushToUser` / `sendPushToOrg` | OS 알림 (포그라운드는 토스트) |

발송 헬퍼는 전부 `functions/src/utils/sendNotification.ts`에 있다. **푸시는 놓칠 수 있는 휘발성 채널**이므로, 사용자가 나중에 확인해야 하는 알림은 반드시 앱 내 알림을 함께 남긴다.

> ⚠️ 운영자(슈퍼관리자) 대상 알림은 별개 경로다 — 이메일/디스코드(`functions/src/utils/notifyNewApplication.ts`, `functions/src/utils/discord.ts`)를 쓰고, 카카오 알림톡은 [add-alimtalk-template](../add-alimtalk-template/SKILL.md)를 따른다. 이 스킬은 **앱 사용자 대상 인앱+푸시**만 다룬다.

> 참고: 과거 `_archive/implement-fcm-push` 스킬의 유효 내용(onMessage 클린업, 만료 토큰 삭제, SW scope)은 이 문서에 흡수됐다. 아카이브 문서를 다시 참조하지 말 것.

---

## 1. 새 알림 유형 추가 — 엔드투엔드 절차

### ① 유형 문자열과 대상 결정
- `type`은 자유 문자열이다 (스키마 enum 없음). 기존 유형: `feedback_reply`, `approval`, `rejection`, `reservation_cancelled`, `reservation_changed`, `admin_notice`.
- 대상이 **개별 사용자**면 `createInAppNotification` + `sendPushToUser`, **기관 전체**면 `createInAppNotificationForOrg` + `sendPushToOrg`(둘 다 `excludeUid`로 발신자 제외 가능).

### ② 서버(Cloud Functions)에서 발송
새 트리거/콜러블은 [add-cloud-function](../add-cloud-function/SKILL.md) 절차대로 만들고, **주 로직(문서 저장 등)이 성공한 뒤** 알림을 발송한다.

```ts
import { sendPushToUser, createInAppNotification } from "./sendNotification"; // utils 기준

// 주 트랜잭션 완료 후:
await sendPushToUser(targetUid, {
    title: "의견에 답변이 도착했습니다",
    body: previewText,               // 푸시 본문은 80자 안팎 미리보기로 자른다
});
await createInAppNotification(
    targetUid,
    "feedback_reply",                // ① 에서 정한 type
    "의견에 답변이 도착했습니다",
    fullText,                        // 앱 내 알림에는 전체 내용 저장
    orgId                            // 조직 필드 — organizationId 로 저장됨 (아래 §3)
);
```

**실전 예시** (그대로 베낄 것):
- 개별 사용자: `functions/src/utils/sendFeedbackReply.ts` — onCall + 권한 검사 + 푸시(미리보기) + 인앱(전문) 순서.
- 기관 전체: `functions/src/utils/sendAdminNotice.ts` — `checkRateLimitByUid`(시간당 20회, [add-rate-limiting](../add-rate-limiting/SKILL.md)) + 기관 소속 검증 + `createInAppNotificationForOrg` → `sendPushToOrg(orgId, ..., uid)`.

### ③ 클라이언트 아이콘 매핑
`src/components/common/NotificationBell.tsx`의 `getNotificationIcon(type)` switch에 새 `type` 케이스를 추가한다 (없으면 ℹ️ 기본값으로 표시되므로 동작은 하지만, 유형별 아이콘이 UX 관례다).

### ④ 딥링크 (선택)
푸시 클릭 시 특정 화면으로 보내려면 `sendPushToUser(uid, notification, { link: "https://..." })` — `data.link`가 webpush `fcmOptions.link`(클릭 URL)로 변환된다. 앱 내 알림은 `message` 본문 속 URL을 `NotificationBell`이 자동으로 링크로 렌더링한다.

### ⑤ 테스트
발송 헬퍼 단위 테스트는 `functions/src/__tests__/sendNotification.test.ts`에 이미 있다 — 새 헬퍼/분기를 추가하면 여기에 케이스를 더한다 ([write-test](../write-test/SKILL.md)).

---

## 2. 발송 헬퍼의 계약 — 지켜야 할 성질

`functions/src/utils/sendNotification.ts` 기준:

| 성질 | 내용 |
|---|---|
| **푸시는 절대 throw하지 않는다** | `sendPushToUser`는 내부에서 catch — 알림 실패가 주 트랜잭션(답변 저장 등)을 깨지 않는다. 새 발송 로직도 이 성질을 유지할 것 |
| **만료 토큰 자동 정리** | `messaging/registration-token-not-registered` 수신 시 `users/{uid}.fcmToken`을 `null`로 초기화한다. 이 로직을 제거하지 말 것 (죽은 토큰 재발송 비용·오류 방지) |
| **토큰 없으면 조용히 스킵** | 푸시 미허용 사용자는 정상 케이스 — 그래서 앱 내 알림 병행이 필수 |
| **기관 전체 발송은 `Promise.allSettled`** | 한 명 실패가 나머지를 막지 않는다. 인앱 대량 생성은 `batch.commit()` 사용 |

---

## 3. `notifications` 컬렉션 — 문서 형태와 보안 규칙

문서 형태 (서버 생성 기준): `{ targetUid, type, title, message, organizationId, read: false, createdAt }`.

> ⚠️ **조직 격리 필드가 `orgId`가 아니라 `organizationId`다.** 대부분의 컬렉션(`activityRecords` 등)은 `orgId`지만 `notifications`는 `organizations`/`users`처럼 `organizationId`를 쓴다 — 쿼리·rules 작성 전에 [.agent/rules/coding-conventions.md](../../rules/coding-conventions.md) §3.3 매핑을 확인할 것.

`firestore.rules`의 `match /notifications/{notificationId}` (298행 부근, [firestore-rules](../../rules/firestore-rules.md) 참고):

- **read**: `resource.data.targetUid == request.auth.uid || isSuperAdmin()` — **수신자 본인만**. 조직 멤버라고 남의 알림을 못 읽는다.
- **create**: superAdmin이거나, 로그인 + `targetUid` 존재 + `organizationId == userOrgId()` + `notificationTargetInMyOrg()` (수신자의 `users` 문서 `organizationId`가 발신자 기관과 같은지 `get()`으로 검증 — 교차 테넌트 알림 주입 차단, 없는 사용자는 fail-closed).
- **update**: 수신자 본인이 `read`·`updatedAt` 키만 변경 가능 (읽음 처리 전용).
- **delete**: 수신자 본인 또는 superAdmin.

Cloud Functions는 Admin SDK라 rules를 우회하지만, **문서 필드 형태는 위와 동일하게** 유지한다 (클라이언트 스키마 파싱·rules 정합성). 클라이언트에서 직접 생성하는 드문 경우(`createNotification` in `src/lib/firestore/notifications.ts`)는 위 create 조건을 만족해야 한다.

읽기 파싱은 `src/types/notification.ts`의 `NotificationSchema`(모든 필드 `.catch` 폴백)로 한다 — 새 필드를 추가하면 스키마에도 `.catch`와 함께 추가 ([advanced-zod-error-handling](../advanced-zod-error-handling/SKILL.md)).

---

## 4. 클라이언트 표시 — 이미 있는 것을 재사용

- CRUD: `src/lib/firestore/notifications.ts` — `subscribeNotifications`(미읽음 실시간, limit 10), `getNotifications`(최근 20), `markNotificationRead`, `deleteNotification`, `createNotification`. 새 화면도 이 함수들을 쓰고 컴포넌트에서 Firestore를 직접 호출하지 않는다 (D9).
- 종 UI: `src/components/common/NotificationBell.tsx` — `AdminLayout`·`EmployeeLayout`에 이미 장착. **드롭다운을 여는 순간 미읽음 전체를 읽음 처리**하는 정책이므로, "확인 버튼을 눌러야 읽음"같은 유형을 만들려면 이 정책과 충돌하는지 먼저 판단한다.
- 오래된 알림의 자동 삭제 스케줄러는 **없다** — 읽음/삭제는 사용자 주도. 대량 발송 유형을 새로 만들면 보존 정책(스케줄러 정리)이 필요한지 검토할 것.

---

## 5. FCM 토큰·서비스 워커 — 손대기 전에 알아야 할 것

- 토큰 저장소는 **`users/{uid}.fcmToken` 단일 필드** (기기 여러 대면 마지막 기기가 이긴다 — 현 설계의 알려진 한계). 발급·갱신은 `src/hooks/useNotification.ts`가 전담: 권한 요청 → `getToken(messaging, { vapidKey: VITE_FIREBASE_VAPID_KEY })` → `updateUser(uid, { fcmToken })` (`src/lib/firestore/users.ts`). 네이티브 앱(Capacitor)은 `@capacitor/push-notifications` 분기.
- 포그라운드 수신은 같은 훅의 `onMessage` → 토스트. **리스너는 반드시 클린업**(`return () => unsubscribe?.()`) — 중복 등록 시 토스트가 여러 번 뜬다.
- 백그라운드 수신은 `public/firebase-messaging-sw.js`. **이 파일은 템플릿** — Firebase 설정값은 빌드 시 `scripts/generate-sw-config.ts`가 주입하므로 설정을 직접 수정하지 않는다. `notification` 필드가 있는 메시지는 SDK가 자동 표시하고, data-only 메시지만 `showNotification`으로 수동 표시한다 (중복 표시 방지 분기 유지).
- iOS Safari 등 `Notification` API가 없는 환경 대비 `getNotificationAPI()` 가드가 있다 — 새 코드에서 `window.Notification`을 맨몸으로 참조하지 말 것. SW 관련 확장은 [add-pwa-feature](../add-pwa-feature/SKILL.md) 참고.

---

## 6. 체크리스트

- [ ] 앱 내 알림 + 푸시 **양 채널** 발송 (푸시 단독 금지 — 미허용 사용자 누락)
- [ ] 알림 발송은 주 로직 성공 **후**, 푸시 실패가 주 트랜잭션을 깨지 않음
- [ ] `notifications` 조직 필드는 `organizationId` (orgId 아님)
- [ ] 콜러블이면 인증·역할·기관 소속 검증 + rate limit
- [ ] `NotificationBell`의 `getNotificationIcon`에 새 type 아이콘 추가
- [ ] 새 필드는 `NotificationSchema`에 `.catch` 폴백과 함께 추가
- [ ] 푸시 딥링크는 `data.link` 사용 (FCM data 값은 전부 string)
- [ ] `firebase-messaging-sw.js`의 설정값 직접 수정 금지 (빌드 주입)
- [ ] `functions/src/__tests__/sendNotification.test.ts`에 테스트 보강
- [ ] `functions/src/index.ts`는 export만, 로직은 모듈에 (D13)
