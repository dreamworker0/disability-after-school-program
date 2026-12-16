/**
 * askAI — FAQ 기반 AI 도우미 callable 단위 테스트.
 *
 * AI 창구(utils/aiClient)·레이트리밋을 목킹해 실제 호출 없이 CI 에서 실행된다.
 * Claude→Gemini 대체 동작 자체는 aiClient.test.ts 가 고정한다.
 *
 * 고정하는 보장:
 *  - 로그인 필수, 질문은 1~500자
 *  - 레이트리밋(uid 당 1분 5회)을 AI 호출 **전에** 검사 — 비용 남용 차단
 *  - Haiku 작업(askAI)으로, 규칙·FAQ 는 system(캐시), 질문은 본문으로 보낸다
 *  - 빈 응답이면 안내 문구, AI 오류는 원문 없이 internal
 */
const mockGenerate = jest.fn();
jest.mock("../utils/aiClient", () => ({ generateAiText: (...a: unknown[]) => mockGenerate(...a) }));
jest.mock("firebase-functions/params", () => ({
    defineSecret: (name: string) => ({ value: () => (name === "ANTHROPIC_API_KEY" ? "anthropic-key" : "gemini-key") }),
}));
const mockRateLimit = jest.fn();
jest.mock("../utils/rateLimit", () => ({ checkRateLimitByUid: (...a: unknown[]) => mockRateLimit(...a) }));
jest.mock("../utils/faqData", () => ({ buildFaqPromptText: () => "[FAQ 목록]" }));

import { HttpsError } from "firebase-functions/v2/https";
import fft from "firebase-functions-test";
import { askAI } from "../api/askAI";

const testEnv = fft({ projectId: "demo-vehicle-log" });
const wrapped = testEnv.wrap(askAI);
const call = (question: unknown) => wrapped({ data: { question }, auth: { uid: "u1", token: {} } } as never);
const aiReq = () => mockGenerate.mock.calls[0][0];

describe("askAI", () => {
    afterAll(() => testEnv.cleanup());
    beforeEach(() => {
        jest.clearAllMocks();
        mockRateLimit.mockResolvedValue(undefined);
        mockGenerate.mockResolvedValue({ text: "  앱은 홈 화면에 추가해 사용합니다.  ", provider: "claude", model: "claude-haiku-5-5" });
        jest.spyOn(console, "error").mockImplementation(() => undefined);
    });

    it("로그인하지 않으면 거부한다", async () => {
        await expect(wrapped({ data: { question: "질문" } } as never)).rejects.toMatchObject({ code: "unauthenticated" });
    });

    it.each([[""], ["   "], [undefined]])("질문이 비어 있으면 거부한다 (%p)", async (q) => {
        await expect(call(q)).rejects.toMatchObject({ code: "invalid-argument" });
        expect(mockGenerate).not.toHaveBeenCalled();
    });

    it("500자를 넘는 질문은 거부한다", async () => {
        await expect(call("가".repeat(501))).rejects.toMatchObject({ code: "invalid-argument" });
        expect(mockRateLimit).not.toHaveBeenCalled();
    });

    it("500자 질문은 받는다", async () => {
        await expect(call("가".repeat(500))).resolves.toHaveProperty("answer");
    });

    it("uid 당 1분 5회 레이트리밋을 검사한다", async () => {
        await call("설치 방법");
        expect(mockRateLimit).toHaveBeenCalledWith("askAI", "u1", 5, 60);
    });

    it("레이트리밋에 걸리면 AI 를 호출하지 않고 그대로 전달한다", async () => {
        mockRateLimit.mockRejectedValue(new HttpsError("resource-exhausted", "요청이 너무 많습니다."));
        await expect(call("설치 방법")).rejects.toMatchObject({ code: "resource-exhausted" });
        expect(mockGenerate).not.toHaveBeenCalled();
    });

    it("FAQ·설명서와 trim 한 질문으로 프롬프트를 만들어 답변을 돌려준다", async () => {
        const result = await call("  설치 방법  ");

        expect(result).toEqual({ answer: "앱은 홈 화면에 추가해 사용합니다." });
        expect(aiReq().task).toBe("askAI");
        expect(aiReq().system).toContain("[FAQ 목록]");
        expect(aiReq().system).not.toContain("설치 방법"); // 질문이 system 에 섞이면 캐시가 매번 깨진다
        expect(aiReq().content).toEqual([{ type: "text", text: expect.stringContaining('"설치 방법"') }]);
        expect(aiReq().gemini).toMatchObject({ maxOutputTokens: 500 });
        expect(mockGenerate.mock.calls[0][1]).toEqual({ anthropic: "anthropic-key", gemini: "gemini-key" });
    });

    it("빈 응답이면 건의하기 안내 문구를 돌려준다", async () => {
        mockGenerate.mockResolvedValue({ text: "", provider: "gemini", model: "gemini-3.1-flash-lite" });
        const result = await call("질문");
        expect(result.answer).toContain("건의하기");
    });

    it("AI 오류는 원문을 노출하지 않고 internal 로 감싼다", async () => {
        mockGenerate.mockRejectedValue(new Error("API key invalid: AIza-secret"));
        const err = await call("질문").catch((e: Error) => e);
        expect(err).toMatchObject({ code: "internal" });
        expect(err.message).not.toContain("AIza");
    });
});
