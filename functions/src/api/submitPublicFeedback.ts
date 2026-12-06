import { onCall, HttpsError } from "firebase-functions/v2/https";
import { getFirestore, FieldValue } from "firebase-admin/firestore";
import { checkGlobalRateLimit, checkRateLimitByUid, clientIpOf } from "../utils/rateLimit";
import { getRateLimits, PUBLIC_INQUIRY_AUTHOR_UID } from "../utils/constants";

/**
 * 입력 길이 상한.
 * Admin SDK 로 쓰므로 firestore.rules 의 feedbacks 길이 제한(message <= 2000)을 거치지 않는다.
 * 상한이 없으면 문서 한도(1MiB)까지 저장되고, 그 본문이 그대로 Gemini 초안 프롬프트로 들어갔다.
 * 로그인 사용자 건의와 같은 기준으로 맞춘다.
 */
export const PUBLIC_FEEDBACK_MAX_LENGTH = {
    userName: 100,
    userEmail: 320,
    message: 2000,
} as const;

// '/' 를 막는다 — 이메일이 레이트리밋 문서 ID 의 일부라, '/' 가 섞이면 경로 오류가 나고
// 레이트리미터가 저장소 장애로 보고 통과(fail-open)시켰다.
const EMAIL_REGEX = /^[^\s@/]+@[^\s@/]+\.[^\s@/]+$/;

export const submitPublicFeedback = onCall(
    {
        region: "asia-northeast3",
        timeoutSeconds: 30,
        enforceAppCheck: true,
    },
    async (request) => {
        const { userName, userEmail, message } = (request.data ?? {}) as Record<string, unknown>;

        // 유효성 검사
        if (typeof userName !== "string" || userName.trim().length === 0) {
            throw new HttpsError("invalid-argument", "이름을 입력해주세요.");
        }
        if (typeof userEmail !== "string" || !EMAIL_REGEX.test(userEmail.trim())) {
            throw new HttpsError("invalid-argument", "유효한 이메일 주소를 입력해주세요.");
        }
        if (typeof message !== "string" || message.trim().length === 0) {
            throw new HttpsError("invalid-argument", "문의 내용을 입력해주세요.");
        }
        const name = userName.trim();
        const safeEmail = userEmail.trim().toLowerCase();
        const body = message.trim();
        if (
            name.length > PUBLIC_FEEDBACK_MAX_LENGTH.userName ||
            safeEmail.length > PUBLIC_FEEDBACK_MAX_LENGTH.userEmail ||
            body.length > PUBLIC_FEEDBACK_MAX_LENGTH.message
        ) {
            throw new HttpsError(
                "invalid-argument",
                `입력이 너무 깁니다. 문의 내용은 ${PUBLIC_FEEDBACK_MAX_LENGTH.message}자 이내로 적어주세요.`,
            );
        }

        // Rate Limit — 이메일 → IP → 전역, 좁은 키부터 센다(submitOrgApplication 과 같은 구조).
        // 이메일은 호출자가 마음대로 바꿀 수 있어 그 키 하나로는 상한이 없는 것과 같았다.
        // 전역을 먼저 세면 좁은 키에서 거부될 요청도 전역 카운터를 소비해, 한 IP 의 반복 호출만으로
        // 그날 정상 문의가 막힌다. 저장 후 트리거가 Gemini·Discord 를 부르므로 저장소 장애 시에는
        // 통과 대신 거부(failClosed)를 택한다.
        const failClosed = { failClosed: true } as const;
        const emailRl = await getRateLimits("submitPublicFeedback");
        await checkRateLimitByUid("submitPublicFeedback", safeEmail, emailRl.max, emailRl.windowSec, failClosed);

        const ipRl = await getRateLimits("submitPublicFeedbackIp");
        await checkRateLimitByUid(
            "submitPublicFeedbackIp",
            clientIpOf(request.rawRequest),
            ipRl.max,
            ipRl.windowSec,
            failClosed,
        );

        const globalRl = await getRateLimits("submitPublicFeedbackGlobal");
        await checkGlobalRateLimit("submitPublicFeedback", globalRl.max, globalRl.windowSec, failClosed);

        try {
            const db = getFirestore();

            await db.collection("feedbacks").add({
                type: "inquiry", // 퍼블릭 문의 명시
                authorUid: PUBLIC_INQUIRY_AUTHOR_UID, // 익명 처리 (DB 필수 항목 회피) — generateFeedbackDraft 가 중복 집계하지 않는 표식
                userName: name,
                userEmail: safeEmail,
                message: body,
                content: body, // 호환성을 위해 둘 다 저장
                status: "unread",
                createdAt: FieldValue.serverTimestamp(),
            });

            return { success: true };
        } catch (error) {
            // Rate limit 에러는 그대로 전파
            if (error instanceof HttpsError) throw error;
            console.error("public feedback error:", error);
            throw new HttpsError("internal", "문의 등록 중 서버 오류가 발생했습니다.");
        }
    }
);
