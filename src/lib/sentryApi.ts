/**
 * 앱이 실제로 사용하는 Sentry API만 재수출하는 모듈.
 *
 * sentryLazy가 이 모듈을 동적 import한다. `import('@sentry/react')`를 직접 쓰면
 * 네임스페이스 전체가 포함되어 트리셰이킹이 사라지므로(청크 47KB→150KB gz),
 * 반드시 이 파일을 거쳐 필요한 심볼만 번들에 담는다.
 */
export {
    init,
    captureException,
    captureMessage,
    setUser,
    setTag,
    browserTracingIntegration,
} from '@sentry/react';
