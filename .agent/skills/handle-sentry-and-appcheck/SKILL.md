---
name: handle-sentry-and-appcheck
description: Sentry 3파일 지연 로딩 구조(sentry.ts·sentryApi.ts·sentryLazy.ts)와 App Check 프로바이더 구성 설명. 에러 리포팅 추가, 노이즈 필터(ignoreErrors/beforeSend) 수정, App Check 관련 작업 시 참고
---

# Sentry & Firebase App Check 구현 가이드

Sentry 에러 리포팅과 Firebase App Check는 **이미 구현되어 있다**. 이 스킬은 그 구현이 어디에 어떻게 있는지, 그리고 무엇을 어디서 고쳐야 하는지를 설명한다. 새로 구현하거나 예시 코드를 복붙해 평행 구현을 만들지 말 것.

---

## 1. Sentry — 3파일 지연 로딩 구조 (2026-07-02, 트리셰이킹 유지)

`@sentry/react`를 정적 import하면 경량 진입점(lightEntry)까지 ~47KB(gzip) SDK 청크가 끌려 들어가고, `import('@sentry/react')`를 직접 쓰면 네임스페이스 전체가 포함되어 트리셰이킹이 사라진다(청크 47KB→150KB gz). 그래서 세 파일로 분리되어 있다:

| 파일 | 역할 |
|------|------|
| `src/lib/sentryLazy.ts` | `withSentry(fn)` 파사드. `sentryApi`를 **동적 import**해 콜백에 넘긴다. SDK 로드 실패 시 리포팅만 조용히 생략. |
| `src/lib/sentryApi.ts` | **`@sentry/react`를 import하는 유일한 파일.** 앱이 실제 쓰는 심볼만 재수출(`init`, `captureException`, `captureMessage`, `setUser`, `setTag`, `browserTracingIntegration`). |
| `src/lib/sentry.ts` | `initSentry()`(DSN·`ignoreErrors`·`denyUrls`·`beforeSend`·`dataCollection`), `setSentryUser()`, `captureError()`. 앱 경로는 `src/appEntry.tsx`가 부팅 직후 `initSentry`를 호출. Web Vitals 는 v11 `browserTracingIntegration` 이 자동 수집한다(예전 `web-vitals`+`setMeasurement` 수동 수집은 중복이라 제거). |

### 절대 규칙

- **`@sentry/react`를 `sentryApi.ts` 밖에서 import(정적/동적 모두)하지 않는다.**
- 새 Sentry 심볼이 필요하면 → `sentryApi.ts`의 재수출 목록에 추가한 뒤 `withSentry(Sentry => Sentry.심볼(...))`로 사용한다.
- 스킬/문서의 `Sentry.init({...})` 정적 예시를 그대로 넣으면 이 구조가 깨진다. init 설정 변경은 `sentry.ts`의 기존 `initSentry` 내부를 수정한다.
- **`dataCollection`(개인정보 수집 범위)을 지우거나 넓히지 않는다.** Sentry v11 은 이 옵션이 없으면 사용자 정보·쿠키·요청/응답 본문·스택 변수까지 **전부 수집**한다(v10 의 `sendDefaultPii` 는 삭제됨). 이 앱의 요청에는 이용자(장애 청소년) 이름·장애 유형이 실린다. 값은 프론트 `SENTRY_DATA_COLLECTION`(`src/lib/sentry.ts`)과 functions(`functions/src/utils/sentry.ts`)에 같은 값으로 있고, 둘 다 `satisfies` 로 Sentry 타입에 묶여 있어 키 오타는 타입 에러가 난다. Sentry 메이저 업그레이드 때는 [마이그레이션 가이드](https://docs.sentry.io/platforms/javascript/migration/)의 기본값 변경부터 확인할 것.

### 앱 코드에서 에러를 보고하는 방법 (우선순위 순)

1. **`logger.error(msg, err)`** (`src/lib/logger.ts`) — 표준 경로. 콘솔 출력 + `withSentry`로 `captureException`(Error 객체가 있으면) 또는 `captureMessage`. `logger.warn`은 warning 레벨 메시지, `logger.info`는 콘솔만.
2. **`captureError(error, context)`** (`src/lib/sentry.ts`) — 콘솔 + 컨텍스트 포함 단일 보고 + 사용자 토스트까지 한 번에. ⚠️ `logger.error`와 함께 쓰면 같은 에러가 **2건 중복 보고**된다 — 하나만 쓴다.
3. **`withSentry(Sentry => ...)`** (`src/lib/sentryLazy.ts`) — 태그·측정치 등 저수준 접근이 필요할 때만.

---

## 2. 노이즈 필터링 — 어디를 고치나

노이즈(인앱 브라우저·브라우저 확장·인프라성 에러) 필터는 이미 광범위하게 구현되어 있다. 새 노이즈 패턴을 억제하려면:

1. **`src/lib/sentry.ts`의 `ignoreErrors` 배열** — 1차 수단. 에러 메시지 문자열/정규식 매칭. 이미 App Check·reCAPTCHA, Facebook WebView, iOS IndexedDB, SW 업데이트 경합, ChunkLoadError 등 수십 개 패턴이 각각 사유 주석과 함께 등록되어 있다. **새 항목도 반드시 "왜 앱 버그가 아닌지" 주석을 단다.**
2. **`sentry.ts`의 `beforeSend`** — 메시지 매칭으로 부족할 때. 현재: DEV 환경 전량 차단, 스택프레임이 `firebase-*` 번들/`recaptcha`에서 발생한 에러 드랍, DOM `removeChild`류 NotFoundError 드랍.
3. **`sentry.ts`의 `denyUrls`** — 브라우저 확장(`chrome-extension://` 등) 출처 차단.
4. **`src/lib/firebase.ts`의 전역 `error`/`unhandledrejection` 핸들러** — Sentry 도달 전 억제 계층. Firestore persistence/IndexedDB 노이즈 억제(+ 캐시 손상 자동 복구), `permission-denied` 중복 보고 억제, reCAPTCHA 타임아웃 억제.

주의: 중요 에러(사용자 동작 실패, DB 기록 실패)까지 삼키는 과잉 패턴을 넣지 않는다. 패턴은 가능한 한 좁게.

---

## 3. Firebase App Check — 실제 구성 (`src/lib/firebase.ts`)

문서·예시에 흔한 `ReCaptchaEnterpriseProvider`가 **아니다**. 실제 구성:

- **PROD**: `ReCaptchaV3Provider(VITE_RECAPTCHA_V3_SITE_KEY)`. 키 미설정 시 경고만 남기고 App Check 비활성.
- **DEV**: 항상 reject하는 `CustomProvider` — 디버그 토큰 모드에서는 SDK가 provider 대신 디버그 토큰을 교환하는데, `ReCaptchaV3Provider`는 그래도 invisible reCAPTCHA 위젯을 로드해 'reCAPTCHA Timeout' 콘솔 에러를 계속 뱉기 때문.
- **디버그 토큰**: `initializeApp` **이전에** `self.FIREBASE_APPCHECK_DEBUG_TOKEN` 설정 (`VITE_APPCHECK_DEBUG_TOKEN` 있으면 그 UUID, 없으면 `true`로 SDK 자동 생성).
- **에뮬레이터 모드**(`VITE_USE_EMULATORS === 'true'`): App Check 초기화 자체를 건너뛴다.
- **동기 초기화 필수**: App Check를 지연 로딩하면 Firestore WebChannel이 프로바이더를 영원히 기다려 무한 로딩이 발생한다. 초기화 위치를 옮기지 말 것.
- 초기화는 `try-catch`로 감싸져 있어 실패해도 앱은 뜬다 (`console.warn`만).

---

## 4. 체크리스트 (수정 작업 시)

1. [ ] `@sentry/react` import가 `sentryApi.ts` 이외 파일에 추가되지 않았는가? (`grep -rn "@sentry/react" src/`로 확인)
2. [ ] 새 노이즈 필터에 "왜 앱 버그가 아닌지" 주석을 달았는가?
3. [ ] `logger.error`와 `captureError`를 같은 에러에 중복 사용하지 않았는가?
4. [ ] App Check 초기화 코드(위치·프로바이더 분기)를 건드렸다면 Firestore 무한 로딩 회귀를 실기기/에뮬레이터로 확인했는가?
5. [ ] 필터 적용 후 Sentry Issues에서 노이즈 감소를 확인하되, 실제 버그 리포트가 사라지지 않았는지도 확인했는가?
