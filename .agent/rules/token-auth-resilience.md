---
description: Firebase Auth 토큰 만료 및 갱신, 세션 유지와 관련된 복원력(Resilience) 가이드라인.
---

# 🛡️ 인증 토큰 복원력 규칙 (Token Auth Resilience)

장애청소년 방과후활동 지원 관리 앱은 모바일 브라우저(Samsung Internet, iOS Safari 등)에서 주로 사용되며, 백그라운드로 전환되었다가 돌아올 때 Firebase 인증 토큰이 만료되거나 세션이 유실될 위험이 높다. 이에 대응하기 위해 아래 규칙을 준수한다.

---

## 1. 세션 유지 (Persistence) 설정

- `src/lib/firebase.ts`에서 Auth 인스턴스 초기화 시 명시적으로 `browserLocalPersistence`를 설정한다.
- iOS Safari ITP(Intelligent Tracking Prevention)로 인해 세션 유지가 꼬이는 것을 방지하기 위해, 초기 렌더링을 차단하더라도 `setPersistence`가 완료된 후 상태 구독을 시작하도록 설계한다.

## 2. 토큰 강제 갱신 로직 (Token Refresh)

토큰 갱신은 직접 `user.getIdToken(true)`를 흩뿌리지 말고 `src/lib/tokenRefresh.ts`의 유틸리티를 사용한다:
- `refreshToken(user)` — 강제 갱신. 네트워크 오류(`auth/network-request-failed`) 시 지수 백오프(1s→2s→4s, 최대 3회) 재시도하고, 진행 중인 갱신 Promise를 재사용해 중복 호출을 방지한다. 네트워크 외 에러는 즉시 전파.
- `refreshTokenSilently(user)` — 실패를 `console.warn`으로 삼키는 fire-and-forget 버전. 초기 로드나 Claims 변경 감지 후 "최선 노력" 갱신에 사용.
- `src/hooks/auth/useVisibilityTokenRefresh.ts`가 탭 활성화 시 토큰을 자동 갱신한다.

## 3. 인증된 HTTP 요청 (authFetch)

직접 `fetch` API를 통해 백엔드(예: Cloud Functions, 프록시)와 통신할 때는 반드시 인증 토큰을 헤더에 포함시켜야 한다.
- 생 `fetch` 대신 `src/lib/authFetch.ts`에 정의된 래퍼 함수를 사용한다.
- `authFetch` 내부에는 **[토큰 갱신 로직] → [헤더에 Bearer 주입] → [401 응답 시 에러 처리]** 가 구현되어 있다.

## 4. 백엔드(Cloud Functions)의 타임아웃 방어

모바일 네트워크 지연으로 인해 토큰 검증이나 API 연동이 길어질 수 있다.
- 2nd gen 함수의 기본 타임아웃은 `60초`다. 기본값으로 부족한 경우(OCR/AI 120초, 백업 540초 등)에만 `timeoutSeconds`를 명시한다 — [cloud-functions.md](cloud-functions.md) §3.2 참고.
- Firebase `deadline-exceeded` 에러를 피하기 위해 무거운 로직 앞단에서 충분한 여유 시간을 할당한다.

## 5. UI/UX 피드백 (AI_RULES.md Rule 2 연동)

> ⛔ **절대 금지**: 401/403 에러 catch에서 강제 `signOut()` 또는 `window.location.href = '/login'` 실행

- 토큰이 유효하지 않아 `FirebaseError: Unauthenticated` (또는 401/403) 오류가 반환되었을 경우:
  1. 먼저 `auth.currentUser.getIdToken(true)`로 토큰 강제 갱신 시도
  2. 갱신 실패 시 Toast UI로 "세션이 만료되었습니다. 새로고침하거나 다시 로그인해주세요." 표시
  3. 사용자의 명시적 액션(버튼 클릭)을 기다린 후에만 로그아웃/리다이렉트
- 상세: [handle-firebase-auth-stability 스킬](../skills/handle-firebase-auth-stability/SKILL.md)
