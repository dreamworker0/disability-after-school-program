/**
 * sentry.ts — Cloud Functions Sentry 초기화
 *
 * @sentry/node로 서버사이드 에러를 수집한다.
 * 프론트엔드와 같은 Sentry 프로젝트를 사용하되,
 * environment: 'cloud-functions' 태그로 구분한다.
 *
 * 테스트 환경(NODE_ENV=test)에서는 Sentry를 초기화하지 않고
 * captureError/flushSentry는 noop으로 동작한다.
 */

import type { NodeOptions } from "@sentry/node";

const DSN = process.env.SENTRY_DSN_FUNCTIONS || "";
const IS_TEST = process.env.NODE_ENV === "test";

const PII_HEADER_DENY = ["forwarded", "-ip", "remote-", "via", "-user"];

/**
 * ⚠️ 개인정보 수집 범위 — 지우지 말 것. Sentry v11 은 dataCollection 을 설정하지 않으면 사용자 정보·쿠키·
 * 요청/응답 본문·스택 변수까지 모두 수집한다. 콜러블 요청 본문에는 이용자(장애 청소년) 이름·장애 유형 등이
 * 실리므로 v10 기본값 수준으로 막는다. 프론트 src/lib/sentry.ts 의 SENTRY_DATA_COLLECTION 과 같은 값.
 */
const SENTRY_DATA_COLLECTION = {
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
} satisfies NonNullable<NodeOptions["dataCollection"]>;

interface SentryLike {
    init(options: { dsn: string; environment: string; tracesSampleRate: number; dataCollection: typeof SENTRY_DATA_COLLECTION }): void;
    captureException(error: unknown, options?: { extra?: Record<string, unknown> }): void;
    captureMessage(message: string, options?: { level?: string; extra?: Record<string, unknown> }): void;
    flush(timeoutMs?: number): Promise<boolean>;
}

let _sentry: SentryLike | null = null;
let _sentryInitialized = false;

function getSentry(): SentryLike | null {
    if (_sentryInitialized) return _sentry;
    _sentryInitialized = true;
    
    if (DSN && !IS_TEST) {
        try {
            // DSN 이 있을 때만 읽는 의도된 지연 로드 — 정적 import 로 바꾸면 모든 함수의 콜드 스타트가 느려진다
            // eslint-disable-next-line @typescript-eslint/no-require-imports
            _sentry = require("@sentry/node");
            _sentry?.init({
                dsn: DSN,
                environment: "cloud-functions",
                tracesSampleRate: 0,
                dataCollection: SENTRY_DATA_COLLECTION,
            });
        } catch {
            // @sentry/node 로드 실패 시 무시
        }
    }
    return _sentry;
}

import { sendDiscordAlert } from "./discord";

/**
 * 에러를 Sentry 와 Discord 에 보고한다.
 *
 * 두 경로는 서로 독립이다 — 예전에는 Sentry DSN 이 없으면 조기 반환해 Discord 장애 알림까지
 * 건너뛰었다. Sentry 는 DSN 이 있고 테스트 환경이 아닐 때만, Discord 는 웹훅이 설정돼 있을 때만 보낸다.
 *
 * 반환값은 Discord 발송 Promise 다(실패는 삼킨다). 응답을 돌려준 뒤에는 Cloud Functions 의 CPU 가
 * 줄어 발송이 끊길 수 있으므로, 응답 전에 끝나야 하는 경로에서는 `await captureError(...)` 로 기다린다.
 * 기존처럼 기다리지 않고 호출해도 된다.
 */
export function captureError(error: unknown, context: Record<string, unknown> = {}): Promise<void> {
    const sentry = getSentry();
    const errorMessage = error instanceof Error ? error.message : String(error ?? "Unknown Error");

    if (sentry) {
        if (error instanceof Error) {
            sentry.captureException(error, { extra: context });
        } else {
            sentry.captureMessage(errorMessage, {
                level: "error",
                extra: context,
            });
        }
    }

    // Discord 장애 알림 — Sentry 설정과 무관하게 보낸다 (웹훅이 없으면 sendDiscordAlert 가 바로 끝난다)
    return sendDiscordAlert({
        title: "🚨 Cloud Functions Exception",
        description: `**Error:** ${errorMessage}\n\n**Context:**\n\`\`\`json\n${JSON.stringify(context, null, 2)}\n\`\`\``.substring(0, 3999),
        color: 16711680, // Red
    }).catch(() => {});
}

/**
 * Sentry에 경고 메시지를 전송한다.
 */
export function captureWarning(message: string, context: Record<string, unknown> = {}): void {
    const sentry = getSentry();
    if (!sentry) return;
    sentry.captureMessage(message, {
        level: "warning",
        extra: context,
    });
}

/**
 * 비동기 핸들러의 에러를 Sentry에 flush한다.
 * Cloud Functions의 짧은 수명주기에서 이벤트가 유실되지 않도록 보장.
 */
export async function flushSentry(timeoutMs = 2000): Promise<void> {
    if (!_sentry) return;
    await _sentry.flush(timeoutMs);
}
