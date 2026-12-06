import { toast } from './toast';
import { withSentry, type SentryApi } from './sentryLazy';

const SENTRY_DSN = import.meta.env.VITE_SENTRY_DSN;

const PII_HEADER_DENY = ['forwarded', '-ip', 'remote-', 'via', '-user'];

/**
 * Sentry v11 개인정보 수집 범위 (initSentry 주석 참고).
 * functions/src/utils/sentry.ts 도 같은 값을 쓴다 — 바꿀 때 함께 바꿀 것.
 */
export const SENTRY_DATA_COLLECTION = {
    userInfo: false,
    cookies: false,
    httpHeaders: {
        request: { deny: PII_HEADER_DENY },
        response: { deny: PII_HEADER_DENY },
    },
    httpBodies: [],
    urlQueryParams: { deny: PII_HEADER_DENY },
    genAI: { inputs: false, outputs: false },
    databaseQueryData: false,
    graphQL: { document: false, variables: false },
    queues: false,
    stackFrameVariables: false,
} satisfies NonNullable<NonNullable<Parameters<SentryApi['init']>[0]>['dataCollection']>;

export function initSentry() {
    if (!SENTRY_DSN) return;

    withSentry(Sentry => {
    Sentry.init({
        dsn: SENTRY_DSN,
        environment: import.meta.env.MODE,
        // 성능 트레이스는 프로덕션 10%만 — 100% 는 페이지 이동마다 트랜잭션을 보내 무료 쿼터를 빠르게 소진한다.
        // (에러 이벤트는 이 값과 무관하게 전부 수집된다)
        tracesSampleRate: import.meta.env.PROD ? 0.1 : 0,
        // 브라우저 성능 및 라우팅 트레이싱 활성화 (v11 부터 Web Vitals 도 자동 수집)
        integrations: [
            Sentry.browserTracingIntegration(),
        ],
        // ⚠️ 개인정보 수집 범위 — 지우지 말 것. Sentry v11 은 dataCollection 을 설정하지 않으면
        // 사용자 정보·쿠키·요청/응답 본문·스택 변수까지 모두 수집한다. 이 앱의 요청에는 이용자(장애 청소년)
        // 이름·장애 유형 등이 실리므로 v10 기본값 수준으로 막는다(공식 가이드의 'v10 기본값 복원' + 스택 변수 차단).
        dataCollection: SENTRY_DATA_COLLECTION,
        // 노이즈 에러 필터링
        ignoreErrors: [
            'ResizeObserver loop',
            'Non-Error promise rejection',
            'Network request failed',
            /is not a function or its return value is not iterable/,
            'Failed to get document because the client is offline',
            /FirebaseError.*unavailable/,
            /is not a valid JavaScript MIME type/,
            // 배포 후 구버전 청크 로드 에러
            'ChunkLoadError',
            /Loading chunk .* failed/,
            /Failed to fetch dynamically imported module/,
            /Importing a module script failed/,
            // 브라우저/PWA 관련 무해한 에러
            'AbortError',
            /Object Not Found Matching Id/,
            // iOS 인앱 브라우저 IndexedDB 연결 끊김 (환경 제한, 앱 버그 아님)
            /Connection to Indexed Database server lost/,
            // Facebook 인앱 브라우저 WebView 내부 에러 (앱 버그 아님)
            /Java object is gone/,
            // Facebook iOS 인앱 브라우저 IndexedDB 에러 (WebView 환경 제한)
            /Object store cannot be found/,
            // Firebase Auth 내부 assertion (iOS Safari ITP 환경에서 redirect 인증 시 발생, 앱 버그 아님)
            /Pending promise was never set/,
            // Service Worker 로드 실패 (배포 후 캐시 불일치, iOS 네트워크 제한 등 환경 이슈)
            /Script .* load failed/,
            // Service Worker 업데이트 경합 에러 (배포 후 SW 교체 시 환경 이슈, 앱 버그 아님)
            /Failed to update a ServiceWorker/,
            // vite-plugin-pwa registerSW 내부에서 iOS Safari SW lifecycle 타이밍 이슈로 발생 (앱 버그 아님)
            /newestWorker is null/,
            // Facebook 인앱 브라우저 네이티브 브릿지 에러 (WebView 내부 이슈, 앱 버그 아님)
            /webkit\.messageHandlers/,
            // Facebook 인앱 브라우저 DOMException (WebView 호환성 이슈, 앱 버그 아님)
            /The object does not support the operation or argument/,
            // iOS Safari IndexedDB 삭제 에러 (사용자 데이터 삭제 또는 iOS 저장공간 자동 정리, 앱 버그 아님)
            /Database deleted by request of the user/,
            // Firestore IndexedDB 내부 캐시 손상 (Firebase SDK 버그, 앱 버그 아님)
            /INTERNAL ASSERTION FAILED/,
            /Unexpected state/,
            // IndexedDB 용량 초과 (사용자 기기 저장공간 부족, 앱 버그 아님)
            /QuotaExceededError/,
            /Encountered full disk/,
            /exceeded the quota/i,
            // 브라우저 비밀번호 관리자/확장이 크로스오리진 프레임 접근 시 발생 (앱 버그 아님)
            /Blocked a frame with origin/,
            // App Check reCAPTCHA Enterprise 타임아웃 (구형 브라우저·느린 네트워크 환경 이슈, 앱 버그 아님)
            /reCAPTCHA.*(Timeout|timeout)/,
            // Whale 브라우저 비밀번호 관리자가 DOM 스캔 중 SecurityError 발생 (브라우저 내부 동작, 앱 버그 아님)
            /hasPasswordField_/,
            // App Check / recaptcha 토큰 실패 에러 제외
            /AppCheck: .*/,
            /reCAPTCHA token is invalid/,
            // React Hydration 에러 제외 (사용자 환경의 번역기 플러그인 등으로 발생)
            /Hydration failed because the initial UI does not match what was rendered on the server/,
            /Text content does not match server-rendered HTML/,
            // Firestore 권한 부족 에러 (앱 내에서 catch 되어 정상 처리되는 케이스 억제)
            /Missing or insufficient permissions/,
            // 브라우저 확장 프로그램(번역기 등)의 중복 Custom Element 선언 에러 억제
            /has already been defined/,
            /A custom element with name 'mce-autosize-textarea' has already been defined/,
            // App Check 500 등 인프라 에러 억제
            /AppCheck.*500/,
            // 의도된 비즈니스 로직 에러 (글로벌 바운더리로 전파되는 노이즈 방지)
            // 구버전 클라이언트 캐시가 보내는 undefined 필드값 Firestore 저장 시도 에러 억제
            /Unsupported field value: undefined/,
        ],
        // 브라우저 확장 프로그램 에러 제외
        denyUrls: [
            /extensions\//i,
            /^chrome:\/\//i,
            /^chrome-extension:\/\//i,
            /^moz-extension:\/\//i,
        ],
        beforeSend(event) {
            // 개발 환경에서는 전송하지 않음
            if (import.meta.env.DEV) return null;

            if (isSdkInternalError(event.exception?.values?.[0]?.stacktrace?.frames)) {
                return null;
            }

            // 모든 브라우저의 DOM NotFoundError (DOMException code 8) 필터링
            // React virtual DOM과 브라우저 내부 동작(확장 프로그램, 자동완성, 콘텐츠 차단 등)의
            // 충돌로 발생하는 환경적 노이즈 (앱 버그 아님)
            // - Chrome/Samsung: "The node to be removed is not a child of this node"
            // - Safari/iOS:     "The object can not be found here"
            const errorMsg = event.exception?.values?.[0]?.value || '';
            if (/removeChild|The node to be removed is not a child|The object can not be found here/i.test(errorMsg)) {
                return null;
            }

            return event;
        },
    });
    // Web Vitals 는 v11 browserTracingIntegration 이 자동 수집한다. 예전의 web-vitals + setMeasurement
    // 수동 수집은 같은 지표를 두 번 보내게 되어 v11 전환 때 제거했다.
    });
}

/**
 * Firebase SDK·reCAPTCHA 내부에서 난 에러인지 (Vite 빌드: firebase-{hash}.js) — beforeSend 가 버린다.
 *
 * Sentry 프레임은 바깥→안쪽 순서라 **마지막 프레임**이 에러가 난 곳이다. 예전에는 프레임 중 하나라도
 * SDK 번들이면 버려서, onSnapshot 콜백·runTransaction 안의 앱 코드 에러처럼 콜스택 바깥쪽에 SDK 프레임이
 * 끼는 실제 버그까지 전부 사라졌다.
 */
export function isSdkInternalError(frames: ReadonlyArray<{ filename?: string }> | undefined): boolean {
    const innermost = frames?.[frames.length - 1]?.filename;
    return !!innermost && (innermost.includes('/firebase-') || innermost.includes('recaptcha'));
}

/**
 * 인증된 사용자 정보를 Sentry 컨텍스트에 설정한다.
 * 에러 발생 시 어떤 사용자/역할/기관에서 발생했는지 추적할 수 있다.
 * @param {{ uid: string, email?: string, role?: string, organizationId?: string }} userInfo
 */
export function setSentryUser(userInfo: { uid: string; email?: string; role?: string; organizationId?: string } | null) {
    if (!SENTRY_DSN) return;
    withSentry(Sentry => {
        if (userInfo) {
            // 이메일은 보내지 않는다 — dataCollection 으로 사용자 정보 수집을 막아 둔 정책과 맞춘다.
            // 사용자 식별은 uid 로 충분하다(필요하면 Firebase Console 에서 uid 로 찾는다).
            Sentry.setUser({ id: userInfo.uid });
            Sentry.setTag('user.role', userInfo.role || 'unknown');
            if (userInfo.organizationId) {
                Sentry.setTag('organizationId', userInfo.organizationId);
            }
        } else {
            Sentry.setUser(null);
        }
    });
}

export function captureError(error: unknown, context: Record<string, unknown> = {}) {
    // logger.error를 거치면 내부의 captureException과 겹쳐 같은 에러가 Sentry에 2건 보고된다.
    // 여기서는 콘솔 출력 + 컨텍스트를 담은 단일 보고만 수행한다.
    console.error(error);
    if (SENTRY_DSN) {
        withSentry(Sentry => Sentry.captureException(error, { extra: context }));
    }
    toast.error('오류가 발생했습니다.');
}
