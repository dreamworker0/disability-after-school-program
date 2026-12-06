---
name: auth-diag
description: 로컬 스토리지 및 IndexedDB를 분석하여 Firebase Auth 토큰 만료 및 좀비 세션 상태를 진단하는 워크플로우
---

# 인증 상태 진단 (Auth Diagnostics)

잦은 자동 로그아웃이나 'permission-denied' 무한 루프가 발생할 때, 현재 브라우저(또는 터미널 환경)에 저장된 세션 상태를 스캔하여 디버깅을 돕는 스크립트입니다.

## 1. 진단 스크립트 실행 안내

브라우저의 Developer Tools (F12) -> Console 창에서 직접 실행하여 인증 상태를 파악할 수 있도록 아래 코드를 사용자에게 안내하세요.

```javascript
// 브라우저 개발자 도구 콘솔에 복사하여 실행
(async function diagnoseAuth() {
  console.log("=== Firebase Auth & App Check Diagnostics ===");

  // 1. LocalStorage의 토큰 점검
  const keys = Object.keys(localStorage).filter(k => k.startsWith('firebase:authUser:'));
  if (keys.length === 0) {
    console.warn("❌ LocalStorage에 인증 정보가 없습니다 (비로그인 상태)");
  } else {
    try {
      const authData = JSON.parse(localStorage.getItem(keys[0]));
      console.log("✅ 유저 UID:", authData.uid);
      console.log("✅ 유저 이메일:", authData.email);
      
      const stsToken = authData.stsTokenManager;
      if (stsToken) {
        const expirationTime = new Date(stsToken.expirationTime);
        const now = new Date();
        console.log("⏱️ 토큰 만료 시간:", expirationTime.toLocaleString());
        
        if (now > expirationTime) {
          console.error("🚨 경고: 로컬 Auth 토큰이 만료되었습니다. (Zombie Session 가능성)");
        } else {
          console.log("✅ 토큰이 아직 유효합니다.");
        }
      }
    } catch (e) {
      console.error("데이터 파싱 에러:", e);
    }
  }

  // 2. App Check 로컬 디버그 토큰 확인
  const appCheckDebugToken = localStorage.getItem('appCheck-debug-token') || window.FIREBASE_APPCHECK_DEBUG_TOKEN;
  if (appCheckDebugToken) {
    console.log("✅ App Check Debug Mode 활성화됨:", appCheckDebugToken);
  } else {
    console.warn("⚠️ App Check Debug 토큰이 없습니다. 로컬에서는 500 에러가 발생할 수 있습니다.");
  }
})();
```

## 2. 에이전트 조치 가이드

사용자가 위 스크립트 실행 결과를 제공하면, 다음 사항을 확인합니다:
1. **토큰이 만료되었는데도 앱이 에러를 뿜으며 리다이렉트를 반복하는가?**
   -> `handle-firebase-auth-stability` 스킬에 따라 403 발생 시 `signOut()`을 즉시 호출하지 않고 토큰 갱신 시도 로직이 앱에 잘 적용되어 있는지 점검합니다.
2. **App Check Debug 토큰이 없어서 데이터 페칭이 실패하는가?**
   -> 로컬 개발 서버(`.env.development`)에 `VITE_FIREBASE_APPCHECK_DEBUG_TOKEN` 환경변수가 제대로 설정되어 있는지 확인하고 주입하도록 안내합니다.
