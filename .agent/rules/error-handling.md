---
description: 에러 핸들링·Sentry 로깅 의무화 규칙. try-catch 작성, 에러 로깅, Sentry 연동 코드를 작성하거나 수정할 때 반드시 따른다.
---

# 글로벌 룰: 에러 핸들링 및 로깅 의무화 (Error Handling & Logging Guidelines)

이 규칙은 `장애청소년 방과후활동 지원 관리` 프로젝트에서 코드를 작성, 수정 또는 에이전트를 통해 기능을 생성할 때 **반드시 준수**해야 하는 글로벌 행동 규칙입니다.

## 1. 목적
조용히 실패하는 예외(Silent Failure)를 방지하고, 에러 모니터링 시스템(Sentry) 및 디버깅 로그를 일관되게 남기기 위함입니다. 본 플랫폼은 다양한 운영체제와 인앱 브라우저에서 실행되므로 예외 관리가 필수적입니다.

## 2. 세부 원칙
- **선행 룰 확인**: 비동기 및 주요 로직을 짤 때 무조건 이 룰을 기준으로 체크.
- **빈 catch 블록 절대 금지**: `try-catch` 구문을 작성할 때 `catch` 블록을 비워두거나 단순히 `console.error`만 남기지 마세요.
- **Sentry 연동 필수**: 프론트엔드 및 백엔드 로직에서 의미 있는 비즈니스 에러가 발생할 소지가 있다면, 항상 Sentry(또는 시스템에 설정된 중앙 집중형 로거)의 `captureException`을 활용해 기록하세요.
- **컨텍스트 포함**: 에러를 로깅할 때 단순 메세지만 보내지 말고, 영향을 받은 사용자 ID, 발생 위치, 관련 데이터(페이로드) 등의 컨텍스트(Context/Breadcrumbs)를 함께 넘겨야 합니다.

## 3. 적용 예시 (권장 패턴 — 프론트엔드)

> ⛔ **`@sentry/react` 정적 import 금지** — 허용 예외는 `src/lib/sentryApi.ts` 단 한 곳뿐이다.
> Sentry SDK는 지연 로딩 구조다(`src/lib/sentryLazy.ts`): 정적 import 하나가 경량 진입점(lightEntry)까지 ~47KB(gzip) SDK 청크를 끌고 들어간다.
> 승인된 경로는 두 가지 — ① `src/lib/logger.ts`의 `logger.error` (**표준**), ② `src/lib/sentryLazy.ts`의 `withSentry` (직접 제어가 필요할 때).
> `Sentry.withScope`는 `sentryApi.ts` 재수출 목록에 없어 사용할 수 없다 — 컨텍스트는 `captureException`의 두 번째 인자 `{ extra }`로 넘긴다.

```typescript
import { logger } from '../lib/logger'; // 표준 경로

try {
  await someAsyncFunction(payload);
} catch (error) {
  // [MUST] 1. 단순히 삼키지 않는다.
  // [MUST] 2. logger.error가 console.error + withSentry(Sentry => Sentry.captureException(...))를
  //           함께 수행한다. Error 객체와 컨텍스트를 인자로 넘기면 extra에 담긴다.
  logger.error('데이터 처리 실패:', error, { payload });

  // [MUST] 3. 사용자에게 안전한 피드백 메세지 제공 (Toast 등)
  showToast("데이터 처리 중 문제가 발생했습니다.");
  throw error; // 필요 시 상위로 전파
}
```

Sentry 이벤트를 세밀하게 제어해야 할 때만 `withSentry`를 직접 사용한다:

```typescript
import { withSentry } from '../lib/sentryLazy';

withSentry(Sentry => Sentry.captureException(error, {
  extra: { payload, userId },
}));
```

> 백엔드(`functions/`)는 `@sentry/node`를 사용하며 지연 로딩 제약이 없다. 위 정적 import 금지는 프론트엔드(`src/`)에만 적용된다.

## 4. 에이전트 체크리스트
에이전트는 사용자가 코드를 수정해달라고 요청할 때 위 사항이 누락되어 있다면 먼저 **"try-catch 및 Sentry 로깅 처리를 포함해 작성해드릴까요?"** 라고 묻거나 코드를 자동으로 보강하여 제시해야 합니다.

---

## 5. 관련 안전 규칙 (SSoT: AI_RULES.md)

> 아래 2가지 안전 규칙의 **원본 정의**는 프로젝트 루트의 [`AI_RULES.md`](../../AI_RULES.md)에 있다.
> 이 문서와 충돌 시 `AI_RULES.md`가 우선한다.

- **Rule 1 — 안전한 데이터 패칭**: Zod `safeParse()` 또는 `.catch()` 폴백 필수. `as` 단언만으로 바인딩 금지.
  → 상세: [advanced-zod-error-handling 스킬](../skills/advanced-zod-error-handling/SKILL.md)
- **Rule 2 — 안전한 인증 에러 핸들링**: 403/permission-denied catch에서 강제 로그아웃/리다이렉트 금지.
  → 상세: [handle-firebase-auth-stability 스킬](../skills/handle-firebase-auth-stability/SKILL.md)

