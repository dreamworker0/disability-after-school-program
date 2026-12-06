/**
 * constants — Cloud Functions 공통 상수
 *
 * Rate Limit 값은 Firebase Remote Config에서 실시간으로 가져온다.
 * Remote Config 미설정/오류 시 DEFAULT_RATE_LIMITS를 fallback으로 사용.
 */
import { getRemoteConfig } from "firebase-admin/remote-config";
import { log } from "./helpers";

/** submitPublicFeedback(비로그인 문의)이 feedbacks 문서에 넣는 작성자 표식 — 그쪽에서 이미 레이트리밋을 센다. */
export const PUBLIC_INQUIRY_AUTHOR_UID = "public-inquiry";

// === Rate Limit 기본값 (Remote Config fallback) ===
export const DEFAULT_RATE_LIMITS = {

    holidayProxy: { max: 10, windowSec: 3600 },     // IP당 시간당 10회

    ocrDocument: { max: 3, windowSec: 60 },          // uid당 분당 3회

    // 기관 신청 서류 사전 판별(Gemini 호출) — 로그인 없는 공개 엔드포인트라 비용 남용 방어선.
    // 접수 자체는 이메일당 시간당 3회로 따로 제한하지만, 서류가 반려된 시도도 이 한도를 쓰므로
    // 잘못 올린 신청자가 곧바로 잠기지 않도록 접수 한도보다 넉넉하게 잡는다.
    submitOrgApplicationScreen: { max: 10, windowSec: 3600 }, // 이메일당 시간당 10회
    // 이메일 키는 공격자가 정하는 값이라 갈아 끼우면 상한이 없는 것과 같다 — IP 키와 전역 상한을 함께 건다.
    // IP 한도는 위 판별 한도와 맞춘다(같은 사무실 회선에서 서류를 두어 번 잘못 올려도 잠기지 않게).
    // 전역은 분산 남용의 최종 방어선 — 정상 신청량(하루 몇 건)보다 훨씬 넉넉하게.
    submitOrgApplicationIp: { max: 10, windowSec: 3600 },       // IP당 시간당 10회
    submitOrgApplicationGlobal: { max: 200, windowSec: 86400 }, // 전역 일 200회
    // 비로그인 공개 문의 — 저장 후 generateFeedbackDraft 트리거가 Gemini 초안 + Discord 를 발화한다.
    // 기관 신청과 같은 이유로 이메일(공격자가 정하는 값) → IP → 전역 세 겹으로 센다.
    submitPublicFeedback: { max: 5, windowSec: 3600 },          // 이메일당 시간당 5회
    submitPublicFeedbackIp: { max: 10, windowSec: 3600 },       // IP당 시간당 10회
    submitPublicFeedbackGlobal: { max: 100, windowSec: 86400 }, // 전역 일 100회
    joinOrganization: { max: 5, windowSec: 3600 },   // uid당 시간당 5회
    regenerateInviteCode: { max: 5, windowSec: 3600 },  // uid당 시간당 5회 (서버 전용 재발급 — 주간활동과 동일)
    sendApprovalEmail: { max: 10, windowSec: 3600 },  // uid당 시간당 10회

    // AI(Gemini) — 토큰이 곧 비용이다. (주간활동 앱과 같은 값)
    // feedbackDraft 는 콜러블이 아니라 **클라이언트가 쓸 수 있는 문서(feedbacks)의 생성 트리거**라 호출부
    // 상한이 없었다 — 로그인만 하면 addDoc 반복으로 Gemini(이미지 최대 5장) + Discord 를 무제한 발화시킬 수
    // 있었다. 트리거 안에서 작성자 uid 로 센다. 정상 건의는 하루 몇 건 수준이다.
    feedbackDraft: { max: 5, windowSec: 3600 },              // 작성자 uid당 시간당 5회
    regenerateFeedbackDraft: { max: 20, windowSec: 3600 },   // uid당 시간당 20회 (superAdmin 전용)

    // 결제 — App Check를 끈 함수(SDK 제약)라 레이트리밋이 인증계정 남용·비용 증폭의 유일한 방어선.
    // 정상 결제는 버튼 클릭 단발성이라 분당 10회면 재시도 여유는 충분하고 무한 반복은 막는다.
    createOrder: { max: 10, windowSec: 60 },         // uid당 분당 10회
    confirmPayment: { max: 10, windowSec: 60 },      // uid당 분당 10회
} as const;

export type RateLimitKey = keyof typeof DEFAULT_RATE_LIMITS;
type RateLimitConfig = { max: number; windowSec: number };

// === 인메모리 캐시 (5분 TTL) ===
let cachedLimits: Record<string, RateLimitConfig> | null = null;
let cacheExpiry = 0;
const CACHE_TTL_MS = 5 * 60 * 1000;

/**
 * Remote Config에서 Rate Limit 값을 가져온다.
 * 캐시 유효 시 캐시 반환, 만료 시 새로 fetch.
 * 실패 시 DEFAULT_RATE_LIMITS fallback.
 */
export async function getRateLimits(name: RateLimitKey): Promise<RateLimitConfig> {
    // 캐시 유효 → 즉시 반환
    if (cachedLimits && Date.now() < cacheExpiry) {
        return cachedLimits[name] || DEFAULT_RATE_LIMITS[name];
    }

    try {
        const rc = getRemoteConfig();
        const template = await rc.getServerTemplate();
        const config = template.evaluate();
        const raw = config.getString("rate_limits");

        if (raw) {
            const parsed = JSON.parse(raw) as Record<string, RateLimitConfig>;
            cachedLimits = parsed;
            cacheExpiry = Date.now() + CACHE_TTL_MS;
            return parsed[name] || DEFAULT_RATE_LIMITS[name];
        }
    } catch (err) {
        const errorMsg = (err as Error).message;
        // Remote Config 템플릿 미설정은 정상적인 fallback 경로 → DEBUG
        const level = errorMsg.includes("NOT_FOUND") ? "DEBUG" : "WARNING";
        log(level, "constants", "Remote Config fetch failed, using defaults", {
            error: errorMsg,
        });
    }

    // fallback
    return DEFAULT_RATE_LIMITS[name];
}

// === 하위 호환성: 동기 접근이 필요한 곳에서 사용 ===
export const RATE_LIMITS = DEFAULT_RATE_LIMITS;

// === 파일 크기 제한 ===
/** base64 인코딩 최대 크기 (원본 ~5MB → base64 ~6.67MB, 여유분 포함 7MB) */
export const MAX_BASE64_SIZE = 7 * 1024 * 1024;
