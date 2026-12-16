/**
 * askAI — AI에게 물어보기 Cloud Function
 *
 * FAQ 데이터 + 사용 설명서를 컨텍스트로 활용하여 사용자 질문에 답변한다.
 * Claude Haiku 로 답하고, 실패하면 Gemini 로 대체한다(utils/aiClient.ts).
 */
import { onCall, HttpsError } from "firebase-functions/v2/https";
import { buildFaqPromptText } from "../utils/faqData";
import { checkRateLimitByUid } from "../utils/rateLimit";
import { generateAiText } from "../utils/aiClient";
import { ANTHROPIC_API_KEY, GEMINI_API_KEY, aiKeys } from "../utils/secretParams";

/**
 * 사용 설명서 요약 텍스트 (manualSections.ts의 핵심 내용을 축약)
 * Cloud Function에서는 프론트엔드 모듈을 직접 import할 수 없으므로 텍스트로 관리
 */
const MANUAL_SUMMARY = `
[사용 설명서 요약 — 관리자 기능]
- 대시보드: 오늘의 활동 현황, 이용자별 방과후활동 요약, 통계를 한눈에 확인
- 직원 관리: 종사원 목록, 역할 변경(관리자↔직원), 초대 코드 발급
- 수급자 관리: 수급자 등록/수정/삭제, 서비스 유형 설정, 다운로드
- 방과후활동 기록: 이용자별 활동 일정표 작성 및 승인
- 통계: 월별 활동 시간 차트, 수급자별 활동 현황, 다운로드(PDF/엑셀)
- 서류 OCR: 비영리 증빙 서류 자동 인식(기관명, 사업자등록번호 등 추출)
- 설정: 이메일/전화번호 수정, 공휴일 관리, 관리자 공지

[사용 설명서 요약 — 직원 기능]
- 홈: 오늘 활동 일정, 수급자 목록 확인
- 방과후활동 일지 작성: 날짜별 활동 입력, AI 서류 OCR 활용
- 내 기록: 본인이 작성한 활동 기록 조회·수정
- 서류 제출: 비영리 증빙 서류 카메라 스캔 제출
- 알림: 활동 승인/반려, 사항 알림 수신
- 설정: 다크 모드, 글자 크기, 알림 설정
- 앱 설치: 홈 화면에 아이콘 추가 (PWA)
`;

export const askAI = onCall(
    {
        region: "asia-northeast3",
        // Claude 대기(최대 15초) 뒤 Gemini 대체까지 들어가도록 30초 → 45초
        timeoutSeconds: 45,
        memory: "256MiB",
        enforceAppCheck: true,
        cors: true,
        secrets: [ANTHROPIC_API_KEY, GEMINI_API_KEY],
    },
    async (request) => {
        // 인증 확인
        if (!request.auth) {
            throw new HttpsError("unauthenticated", "로그인이 필요합니다.");
        }

        const uid = request.auth.uid;
        const question = (request.data as { question?: string })?.question?.trim();

        if (!question) {
            throw new HttpsError("invalid-argument", "질문을 입력해주세요.");
        }

        if (question.length > 500) {
            throw new HttpsError("invalid-argument", "질문은 500자 이내로 입력해주세요.");
        }

        // Rate limit: 1분에 5회
        await checkRateLimitByUid("askAI", uid, 5, 60);

        try {
            const faqText = buildFaqPromptText();

            // 규칙·FAQ·설명서는 질문과 무관하게 같으므로 system 으로 분리한다 — Claude 가 캐시해 반복 비용을 줄인다.
            const system = `당신은 '장애청소년 방과후 교실 기록관리 시스템'의 AI 도우미입니다.
사용자의 질문에 친절하고 정확하게 답변해주세요.

[중요 규칙]
1. 아래 FAQ 데이터와 사용 설명서를 기반으로만 답변하세요.
2. 모르는 내용이면 "죄송합니다, 정확한 답변이 어렵습니다. '건의하기'를 통해 개발자에게 직접 문의해주세요."라고 안내하세요.
3. 답변은 2~4문장으로 간결하게 작성하세요.
4. 존댓말을 사용하세요.
5. 기술 전문 용어(PWA, API 등)는 쉬운 말로 바꿔주세요.
6. 답변의 맨 마지막에는 **반드시** 아래 형식 그대로 안내 문구를 추가하세요. FAQ 토큰을 문장 안에 섞지 마세요.
   - 관련 FAQ가 있을 때 (정확히 이 형식을 따르세요):
     자세한 내용은 아래 링크를 참고하세요.
     FAQ[faq_id]
   - 관련 FAQ가 여러 개일 때도 한 줄씩 나열하세요:
     자세한 내용은 아래 링크를 참고하세요.
     FAQ[faq_id_1]
     FAQ[faq_id_2]
   - 관련 FAQ가 없다면: "자세한 내용은 FAQ를 참고해주세요."
7. 절대 허위 정보를 만들어내지 마세요.

[자주 하는 질문(FAQ)]
${faqText}

${MANUAL_SUMMARY}`;

            const response = await generateAiText(
                {
                    task: "askAI",
                    logTag: "askAI",
                    system,
                    content: [{ type: "text", text: `[사용자 질문]\n"${question}"\n\n답변:` }],
                    gemini: { maxOutputTokens: 500, temperature: 0.3 },
                },
                aiKeys(),
            );

            const answer = response.text?.trim() || "죄송합니다, 답변을 생성하지 못했습니다. '건의하기'를 통해 개발자에게 직접 문의해주세요.";

            return { answer };
        } catch (err: unknown) {
            // Rate limit 에러는 그대로 전파
            if (err instanceof HttpsError) throw err;

            const error = err as Error;
            console.error("[askAI] 오류:", error.message);
            throw new HttpsError("internal", "답변 생성 중 오류가 발생했습니다. 잠시 후 다시 시도해주세요.");
        }
    }
);
