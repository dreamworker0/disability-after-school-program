/**
 * Sentry SDK 지연 로딩 파사드.
 *
 * @sentry/react를 정적 import하면 logger/Zod 폴백을 거쳐 경량 진입점(lightEntry)까지
 * ~47KB(gzip) SDK 청크가 끌려 들어간다. 실제 리포팅/초기화 시점에만 동적 로드한다.
 * (앱 경로는 appEntry가 부팅 직후 initSentry를 호출하므로 사실상 곧바로 로드된다.)
 */
export type SentryApi = typeof import('./sentryApi');

let sentryModulePromise: Promise<SentryApi> | null = null;

export function withSentry(fn: (sentry: SentryApi) => void): void {
    // 트리셰이킹 유지를 위해 @sentry/react 직접 import 대신 sentryApi(필요 심볼만 재수출)를 로드한다
    if (!sentryModulePromise) {
        // 일시적 네트워크 오류로 최초 로드가 실패하면 캐시를 비워 다음 호출에서 재시도한다
        sentryModulePromise = import('./sentryApi').catch((err) => {
            sentryModulePromise = null;
            throw err;
        });
    }
    sentryModulePromise.then(fn).catch(() => { /* SDK 로드 실패 시 리포팅만 생략 */ });
}
