/**
 * rateLimit — Firestore 기반 Rate Limiting 유틸리티
 * 사용자(uid) 또는 IP별로 요청 횟수를 제한한다.
 *
 * ## fail-open 이 기본이고, 비용이 드는 곳만 fail-closed
 *
 * Firestore 접근이 실패했을 때 기본 동작은 **통과**(fail-open)다 — 레이트리밋 저장소 장애가
 * 곧 기능 전면 중단이 되지 않게 하는 의도된 선택이다. 다만 그 트레이드오프가 성립하지 않는
 * 엔드포인트가 있다: **호출 한 번이 곧 돈**인 곳(Gemini OCR·AI, 비인증 기관 신청)에서는
 * 리밋이 꺼진 창이 곧 비용 남용 창이다. 그런 호출부는 `{ failClosed: true }` 로 거부를 택한다.
 */
import { getFirestore, FieldValue } from "firebase-admin/firestore";
import { HttpsError } from "firebase-functions/https";
import { log } from "./helpers";

const RATE_LIMIT_COLLECTION = "_rateLimits";

/** 전역(호출자 무관) 상한의 주체 키. `_rateLimits/{fn}:__global__:{window}` 한 문서로 센다. */
const GLOBAL_SUBJECT = "__global__";

export interface RateLimitOptions {
    /**
     * Firestore 접근 실패 시 요청을 **거부**한다(기본값 false = 통과).
     *
     * 호출 한 번이 외부 API 비용으로 이어지는 엔드포인트에만 쓴다. 켜면 Firestore 장애가
     * 그 기능의 가용성 장애로 전이되는 대신, 리밋이 꺼진 채 열려 있는 창이 없어진다.
     */
    failClosed?: boolean;
}

/**
 * 시간 윈도우 키 생성 (분 단위 또는 시간 단위)
 */
function getWindowKey(windowSeconds: number): string {
    const now = Date.now();
    const windowMs = windowSeconds * 1000;
    const windowStart = Math.floor(now / windowMs) * windowMs;
    return String(windowStart);
}

/** 윈도우 길이를 사람이 읽는 문구로. */
function windowLabel(windowSeconds: number): string {
    if (windowSeconds >= 86400) return `${Math.floor(windowSeconds / 86400)}일`;
    if (windowSeconds >= 3600) return `${Math.floor(windowSeconds / 3600)}시간`;
    return `${Math.floor(windowSeconds / 60)}분`;
}

/**
 * 카운터 1건을 트랜잭션으로 소비한다.
 *
 * @returns 초과했으면 `{ exceeded: true }`. Firestore 접근이 실패하면 예외를 그대로 던진다 —
 *          fail-open/closed 판단은 호출한 공개 함수가 한다.
 */
async function consume(
    docId: string,
    fields: Record<string, unknown>,
    maxRequests: number,
    windowSeconds: number,
): Promise<{ exceeded: boolean; count: number }> {
    const db = getFirestore();
    const ref = db.collection(RATE_LIMIT_COLLECTION).doc(docId);

    return await db.runTransaction(async (tx) => {
        const doc = await tx.get(ref);
        const currentCount = doc.exists ? (doc.data()?.count || 0) : 0;

        if (currentCount >= maxRequests) {
            return { exceeded: true, count: currentCount };
        }

        tx.set(ref, {
            ...fields,
            count: FieldValue.increment(1),
            expiresAt: new Date(Date.now() + windowSeconds * 1000),
            updatedAt: FieldValue.serverTimestamp(),
        }, { merge: true });

        return { exceeded: false, count: currentCount + 1 };
    });
}

/**
 * Rate Limit 검사 (onCall 함수용 — uid 기반)
 *
 * @param functionName 함수 이름 (예: "ocrDocument")
 * @param uid 사용자 UID (비인증 엔드포인트는 이메일 등 식별자를 대신 넣는다)
 * @param maxRequests 윈도우 내 최대 요청 수
 * @param windowSeconds 시간 윈도우 (초)
 * @param options `failClosed` — Firestore 장애 시 통과(기본) 대신 거부
 * @throws HttpsError("resource-exhausted") 초과 시
 * @throws HttpsError("unavailable") failClosed 이고 Firestore 접근이 실패했을 때
 */
export async function checkRateLimitByUid(
    functionName: string,
    uid: string,
    maxRequests: number,
    windowSeconds: number,
    options: RateLimitOptions = {},
): Promise<void> {
    const docId = `${functionName}:${uid}:${getWindowKey(windowSeconds)}`;

    let result: { exceeded: boolean; count: number };
    try {
        result = await consume(docId, { functionName, uid }, maxRequests, windowSeconds);
    } catch (err) {
        return handleStoreFailure(functionName, { uid }, err, options);
    }

    if (result.exceeded) {
        log("WARNING", functionName, "Rate limit exceeded", { uid, count: result.count, maxRequests, windowSeconds });
        throw new HttpsError(
            "resource-exhausted",
            `요청이 너무 많습니다. ${windowLabel(windowSeconds)} 후 다시 시도해주세요.`
        );
    }
}

/**
 * 전역 상한 검사 — 호출자와 무관하게 이 함수의 총 호출 수를 센다.
 *
 * 호출자별 키만 있으면 **키를 갈아 끼울 수 있는 비인증 엔드포인트**에서는 상한이 없는 것과
 * 같다(예: `submitOrgApplication` 은 이메일을 키로 쓰는데 이메일은 공격자가 정한다).
 * 전역 상한은 그 경우의 최종 방어선이므로 정상 사용량보다 넉넉히 두고, 넘으면 거부한다.
 *
 * @throws HttpsError("resource-exhausted") 초과 시
 */
export async function checkGlobalRateLimit(
    functionName: string,
    maxRequests: number,
    windowSeconds: number,
    options: RateLimitOptions = {},
): Promise<void> {
    const docId = `${functionName}:${GLOBAL_SUBJECT}:${getWindowKey(windowSeconds)}`;

    let result: { exceeded: boolean; count: number };
    try {
        result = await consume(docId, { functionName, uid: GLOBAL_SUBJECT }, maxRequests, windowSeconds);
    } catch (err) {
        return handleStoreFailure(functionName, { scope: "global" }, err, options);
    }

    if (result.exceeded) {
        // 전역 상한에 닿는 것은 정상 트래픽이 아니다 — 운영자가 봐야 하므로 count 를 남긴다.
        log("WARNING", functionName, "Global rate limit exceeded", { count: result.count, maxRequests, windowSeconds });
        throw new HttpsError(
            "resource-exhausted",
            "현재 요청이 몰려 접수를 잠시 제한하고 있습니다. 잠시 후 다시 시도해주세요."
        );
    }
}

/** Firestore 접근 실패 처리 — fail-open(로그만) 또는 fail-closed(거부). */
function handleStoreFailure(
    functionName: string,
    context: Record<string, unknown>,
    err: unknown,
    options: RateLimitOptions,
): void {
    // HttpsError 는 그대로 재전파 (consume 안에서는 던지지 않지만 방어적으로)
    if (err instanceof HttpsError) throw err;

    const error = (err as Error).message;
    if (options.failClosed) {
        log("ERROR", functionName, "Rate limit check failed, rejecting request (fail-closed)", { ...context, error });
        throw new HttpsError(
            "unavailable",
            "일시적인 오류로 요청을 처리할 수 없습니다. 잠시 후 다시 시도해주세요."
        );
    }
    log("WARNING", functionName, "Rate limit check failed, allowing request", { ...context, error });
}

/**
 * Rate Limit 검사 (onRequest 함수용 — IP 기반)
 *
 * @param functionName 함수 이름 (예: "holidayProxy")
 * @param ip 클라이언트 IP
 * @param maxRequests 윈도우 내 최대 요청 수
 * @param windowSeconds 시간 윈도우 (초)
 * @returns true면 초과, false면 통과. Firestore 장애 시 fail-open 으로 false.
 */
export async function checkRateLimitByIp(
    functionName: string,
    ip: string,
    maxRequests: number,
    windowSeconds: number
): Promise<boolean> {
    // IP에 포함된 특수문자(콜론, 점)를 안전한 문자로 치환
    const safeIp = ip.replace(/[.:]/g, "_");
    const docId = `${functionName}:${safeIp}:${getWindowKey(windowSeconds)}`;

    try {
        const { exceeded } = await consume(docId, { functionName, ip: safeIp }, maxRequests, windowSeconds);
        if (exceeded) {
            log("WARNING", functionName, "Rate limit exceeded (IP)", { ip: safeIp, maxRequests, windowSeconds });
        }
        return exceeded;
    } catch (err) {
        // Firestore 에러 시 Rate Limit을 무시하고 통과
        log("WARNING", functionName, "Rate limit check failed (IP), allowing request", { ip: safeIp, error: (err as Error).message });
        return false;
    }
}

/**
 * 콜러블 요청에서 클라이언트 IP 를 뽑는다.
 *
 * Cloud Functions 는 프록시 뒤에 있어 `x-forwarded-for` 의 **첫 항목**이 클라이언트다
 * (뒤쪽은 우리 인프라가 붙인 것이라 신뢰할 수 없다 — 첫 항목도 위조 가능하지만, 위조하면
 * 그만큼 키가 흩어져 카운트가 늘지 않을 뿐이므로 전역 상한과 함께 쓴다).
 *
 * @returns Firestore 문서 ID 로 쓸 수 있게 정규화한 IP. 알 수 없으면 `"unknown"`.
 */
export function clientIpOf(rawRequest: { headers?: Record<string, unknown>; ip?: string } | undefined): string {
    const forwarded = rawRequest?.headers?.["x-forwarded-for"];
    const chain = Array.isArray(forwarded) ? forwarded[0] : forwarded;
    const first = typeof chain === "string" ? chain.split(",")[0].trim() : "";
    const ip = (first || (typeof rawRequest?.ip === "string" ? rawRequest.ip : "")).slice(0, 45);
    // IP 모양이 아니면 문자를 걸러 남기지 않고 'unknown' 으로 접는다 — 걸러낸 잔재를
    // 문서 ID 로 쓰면 서로 다른 입력이 같은 키로 뭉쳐 카운트가 뒤섞인다.
    // (IPv4 = 점 4묶음, IPv6 = 16진수와 콜론만. '/' 같은 경로 문자는 여기서 전부 탈락한다.)
    const isIpv4 = /^\d{1,3}(\.\d{1,3}){3}$/.test(ip);
    const isIpv6 = ip.includes(":") && /^[0-9a-fA-F:]+$/.test(ip);
    if (!isIpv4 && !isIpv6) return "unknown";
    return ip;
}

/** 한 번에 지우는 문서 수 (Firestore 배치 한도 500 미만) */
const CLEANUP_BATCH_SIZE = 450;
/** 한 실행에서 처리할 최대 배치 수 — 폭주 시에도 실행 시간이 무한정 늘지 않게 한다 */
const CLEANUP_MAX_BATCHES = 20;

/**
 * 만료된 Rate Limit 문서 정리.
 *
 * 원래 의도는 GCP Firestore 콘솔에서 `expiresAt` 에 TTL 정책을 걸어 자동 만료시키는 것이다.
 * 다만 그 설정은 레포에 남지 않아 **설정 여부를 코드로 확인할 수 없고**, 한동안 이 함수가
 * 어디에서도 호출되지 않은 채 방치돼 `_rateLimits` 가 무한히 쌓일 수 있는 상태였다.
 * 그래서 `scheduler/cleanupRateLimits.ts` 가 매일 이 함수를 돌린다 — TTL 정책이 켜져 있으면
 * 지울 게 없어 즉시 끝나므로(읽기 1회) 중복이어도 비용이 사실상 없다.
 *
 * @returns 삭제한 문서 수
 */
export async function cleanupExpiredRateLimits(): Promise<number> {
    const db = getFirestore();
    const now = new Date();
    let totalDeleted = 0;

    for (let i = 0; i < CLEANUP_MAX_BATCHES; i++) {
        const expired = await db.collection(RATE_LIMIT_COLLECTION)
            .where("expiresAt", "<", now)
            .limit(CLEANUP_BATCH_SIZE)
            .get();

        if (expired.empty) break;

        const batch = db.batch();
        expired.docs.forEach((doc) => batch.delete(doc.ref));
        await batch.commit();
        totalDeleted += expired.size;

        if (expired.size < CLEANUP_BATCH_SIZE) break;
    }

    if (totalDeleted > 0) {
        log("INFO", "cleanupRateLimits", `Cleaned up ${totalDeleted} expired rate limit entries`);
    }
    return totalDeleted;
}
