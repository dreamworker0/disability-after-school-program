---
name: implement-fcm-push
description: FCM 푸시 알림 권한 처리, 서비스 워커 등록, 토큰 관리 가이드
---

# FCM Push Notification 가이드

최근 FCM 연동 중 발생했던 "401 Unauthorized" 및 중복 렌더링 오류를 방지하기 위해 다음 패턴을 준수합니다.

## 1. VAPID Key 설정
클라이언트가 토큰을 발급받으려면 `getToken`에 제공되는 VAPID 키가 정확해야 합니다. 해당 키는 환경 변수로 관리하거나 안전하게 보관합니다.

## 2. 서비스 워커 등록
브라우저 환경에 따라 서비스 워커가 제대로 등록되지 않을 수 있습니다. 수동으로 `firebase-messaging-sw.js`를 등록하여 scope 문제를 예방하는 것이 좋습니다.

```typescript
// useNotification.ts 또는 별도 헬퍼
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('/firebase-messaging-sw.js')
    .then((registration) => {
      console.log('Service Worker 등록 성공:', registration);
    })
    .catch((err) => {
      console.error('Service Worker 등록 실패:', err);
    });
}
```

## 3. onMessage 핸들러 중복 방지
React 컴포넌트(예: 커스텀 훅) 내에서 `onMessage` 리스너를 설정할 때는 반드시 클린업(cleanup) 함수를 제공하여 리스너가 중복 등록되지 않도록 합니다.

```typescript
useEffect(() => {
  const unsubscribe = onMessage(messaging, (payload) => {
    console.log('메시지 수신: ', payload);
  });
  
  return () => {
    unsubscribe(); // 언마운트 시 클린업
  };
}, []);
```

## 4. 백엔드(Cloud Functions) 검증
푸시 메시지는 Admin SDK를 통해 발송되며, 서비스 어카운트의 권한이 필요합니다. Functions에서 발송 로직 작성 시 유효하지 않은 토큰(NotRegistered 등)은 DB에서 자동으로 삭제하는 로직을 포함시켜야 비용과 오류를 절감할 수 있습니다.
