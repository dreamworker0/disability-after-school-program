---
name: pwa-to-native-migration-guide
description: PWA 환경의 한계(세션 유실 등)를 극복하기 위해 Native App(Capacitor 등)으로 전환할 때의 브릿지 패턴 및 환경 분기 가이드
---

# PWA to Native (Capacitor) 마이그레이션 가이드

웹뷰(In-App Browser)나 iOS Safari PWA 등 모바일 웹 환경에서 발생하는 고질적인 Firebase Auth 세션 유실(좀비 세션) 문제를 해결하기 위해, 웹앱을 네이티브 래퍼(주로 Capacitor)로 패키징할 때 참고하는 가이드입니다.

## 1. Native 환경 감지

코드 내에서 현재 앱이 순수 웹인지, 네이티브 컨테이너(Capacitor) 내부에서 동작 중인지 파악해야 합니다.

```typescript
import { Capacitor } from '@capacitor/core';

export const isNativeApp = () => {
  return Capacitor.isNativePlatform();
};
```

## 2. Firebase Auth 상태 유지 전락

순수 웹 환경에서는 브라우저의 IndexedDB/LocalStorage를 통해 세션을 유지하지만, iOS/Android 네이티브 웹뷰는 앱이 종료되거나 OS 정책에 의해 스토리지 데이터가 예고 없이 날아갈 수 있습니다.

### 네이티브 플러그인 활용
Capacitor를 사용할 경우 `@capacitor-firebase/authentication` 같은 네이티브 플러그인을 사용하여, 웹 계층이 아닌 네이티브 계층에 안전하게 인증 상태를 저장하도록 위임합니다.

```typescript
import { Capacitor } from '@capacitor/core';
import { getAuth, indexedDBLocalPersistence, initializeAuth } from 'firebase/auth';

let auth;

if (Capacitor.isNativePlatform()) {
  // Native 환경에서는 Capacitor 커스텀 플러그인 또는 Native 기반 영속성 사용
  // React Native의 경우 AsyncStorage 기반 persistence를 사용해야 함
  // auth = initializeAuth(app, { persistence: getReactNativePersistence(...) });
} else {
  // 웹 환경 기본 로직
  auth = getAuth(app);
}
```

## 3. 푸시 알림 (FCM) 처리 차이점

- **웹 (PWA)**: 서비스 워커(Service Worker)를 통해 푸시 수신 및 토큰 발급.
- **네이티브 (Capacitor)**: `@capacitor/push-notifications` 플러그인을 사용하여 APNs(iOS) 및 FCM(Android) 토큰 발급.

### 환경 분기 예시

```typescript
export const requestPushPermission = async () => {
  if (isNativeApp()) {
    // Native Push Permission Request
    const { PushNotifications } = await import('@capacitor/push-notifications');
    let permStatus = await PushNotifications.checkPermissions();
    if (permStatus.receive === 'prompt') {
      permStatus = await PushNotifications.requestPermissions();
    }
    if (permStatus.receive === 'granted') {
      await PushNotifications.register();
    }
  } else {
    // Web (PWA) Push Permission Request
    const permission = await Notification.requestPermission();
    if (permission === 'granted') {
      // getToken() 로직
    }
  }
}
```

## 에이전트 지침
- 알림, 카메라, 저장소, 위치, 인증 관련 코드를 작성할 때 향후 네이티브 확장을 고려하여 반드시 `isNativeApp()` 분기가 들어갈 자리를 주석으로라도 명시해두세요.
- 모바일 전용 UI(예: 하단 네비게이션, 안전 영역 padding-bottom) 작성 시 `env(safe-area-inset-bottom)` 속성을 적극 활용하세요.
