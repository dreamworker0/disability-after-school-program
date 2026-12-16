/**
 * aiClient — Claude 우선 · Gemini 대체 생성형 AI 창구 단위 테스트.
 *
 * 두 SDK 를 목킹해 실제 호출 없이 CI 에서 실행된다.
 *
 * 고정하는 보장:
 *  - 기능별 Claude 모델(판독=Opus, 초안=Sonnet, 도우미=Haiku)과 호출 설정
 *  - Claude 오류·거절·출력 한도·빈 응답·미지원 첨부·키 없음 → 같은 요청을 Gemini 로
 *  - 키·권한 오류는 console.error 로 남는다(설정 문제를 Gemini 가 조용히 덮지 않게)
 *  - 둘 다 실패하면 Gemini 오류를 던진다
 */
const mockClaude = jest.fn();
const mockAnthropicCtor = jest.fn();
jest.mock("@anthropic-ai/sdk", () => {
    class APIError extends Error {}
    class AuthenticationError extends APIError {}
    class PermissionDeniedError extends APIError {}
    const Anthropic = jest.fn().mockImplementation((opts: unknown) => {
        mockAnthropicCtor(opts);
        return { beta: { messages: { create: (...a: unknown[]) => mockClaude(...a) } } };
    });
    Object.assign(Anthropic, { APIError, AuthenticationError, PermissionDeniedError });
    return { __esModule: true, default: Anthropic };
});
const mockGemini = jest.fn();
jest.mock("@google/genai", () => ({
    GoogleGenAI: jest.fn().mockImplementation(() => ({ models: { generateContent: (...a: unknown[]) => mockGemini(...a) } })),
}));

import Anthropic from "@anthropic-ai/sdk";
import { generateAiText, CLAUDE_MODELS, GEMINI_FALLBACK_MODEL, type AiRequest } from "../utils/aiClient";

const KEYS = { anthropic: "sk-ant-test", gemini: "gemini-test" };
const claudeOk = (text: string, extra: Record<string, unknown> = {}) => ({
    model: "claude-test",
    stop_reason: "end_turn",
    content: [{ type: "thinking", thinking: "" }, { type: "text", text }],
    ...extra,
});
const req = (over: Partial<AiRequest> = {}): AiRequest => ({
    task: "askAI",
    logTag: "test",
    system: "규칙과 FAQ",
    content: [{ type: "text", text: "질문" }],
    ...over,
});
const claudeArgs = () => mockClaude.mock.calls[0][0];
const geminiParts = () => mockGemini.mock.calls[0][0].contents[0].parts;

beforeEach(() => {
    jest.clearAllMocks();
    mockClaude.mockResolvedValue(claudeOk("  클로드 답변  "));
    mockGemini.mockResolvedValue({ text: " 제미나이 답변 " });
    jest.spyOn(console, "log").mockImplementation(() => undefined);
    jest.spyOn(console, "warn").mockImplementation(() => undefined);
    jest.spyOn(console, "error").mockImplementation(() => undefined);
});

describe("Claude 우선 호출", () => {
    it("Claude 가 답하면 Gemini 를 부르지 않고 text 블록만 이어 돌려준다", async () => {
        const result = await generateAiText(req(), KEYS);
        expect(result).toEqual({ text: "클로드 답변", provider: "claude", model: "claude-test" });
        expect(mockGemini).not.toHaveBeenCalled();
    });

    it.each([
        ["orgDocumentOcr", "claude-opus-5-5"],
        ["feedbackDraft", "claude-sonnet-5-5"],
        ["askAI", "claude-haiku-5-5"],
    ] as const)("%s 는 %s 를 쓴다", async (task, model) => {
        expect(CLAUDE_MODELS[task]).toBe(model);
        await generateAiText(req({ task }), KEYS);
        expect(claudeArgs().model).toBe(model);
    });

    it("system 은 캐시 표시를 달아 보내고, SDK 재시도는 끈다", async () => {
        await generateAiText(req(), KEYS);
        expect(claudeArgs().system).toEqual([{ type: "text", text: "규칙과 FAQ", cache_control: { type: "ephemeral" } }]);
        expect(mockAnthropicCtor).toHaveBeenCalledWith(expect.objectContaining({ apiKey: "sk-ant-test", maxRetries: 0 }));
    });

    it("AI 도우미(Haiku)는 생각을 끄고 서버 측 대체 모델을 쓰지 않는다", async () => {
        await generateAiText(req({ task: "askAI" }), KEYS);
        expect(claudeArgs()).toMatchObject({ thinking: { type: "disabled" }, output_config: { effort: "low" } });
        expect(claudeArgs()).not.toHaveProperty("fallbacks");
        expect(claudeArgs()).not.toHaveProperty("temperature");
    });

    it.each(["orgDocumentOcr", "feedbackDraft"] as const)("%s 는 거절 시 서버 측 대체(fallbacks: default)를 켠다", async (task) => {
        await generateAiText(req({ task }), KEYS);
        expect(claudeArgs()).toMatchObject({ betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" });
        expect(claudeArgs()).not.toHaveProperty("thinking"); // Opus 는 생각을 끌 수 없다 — 보내면 400
    });

    it("이미지는 image 블록, PDF 는 document 블록으로 순서대로 보낸다", async () => {
        await generateAiText(req({
            task: "orgDocumentOcr",
            system: undefined,
            content: [
                { type: "media", data: "IMG", mimeType: "image/png" },
                { type: "media", data: "PDF", mimeType: "application/pdf" },
                { type: "text", text: "판독" },
            ],
        }), KEYS);
        expect(claudeArgs()).not.toHaveProperty("system");
        expect(claudeArgs().messages).toEqual([{
            role: "user",
            content: [
                { type: "image", source: { type: "base64", media_type: "image/png", data: "IMG" } },
                { type: "document", source: { type: "base64", media_type: "application/pdf", data: "PDF" } },
                { type: "text", text: "판독" },
            ],
        }]);
    });
});

describe("Gemini 대체", () => {
    const expectGemini = (result: { provider: string; text: string; model: string }) => {
        expect(result).toEqual({ text: "제미나이 답변", provider: "gemini", model: GEMINI_FALLBACK_MODEL });
        expect(mockGemini).toHaveBeenCalledTimes(1);
    };

    it("Claude API 오류면 같은 내용으로 Gemini 를 부른다 (system 이 맨 앞)", async () => {
        mockClaude.mockRejectedValue(new Error("529 overloaded"));
        expectGemini(await generateAiText(req({ gemini: { maxOutputTokens: 500, temperature: 0.3 } }), KEYS));
        expect(geminiParts()).toEqual([{ text: "규칙과 FAQ" }, { text: "질문" }]);
        expect(mockGemini.mock.calls[0][0].config).toEqual({ maxOutputTokens: 500, temperature: 0.3 });
        expect(console.warn).toHaveBeenCalledWith(expect.stringContaining("529 overloaded"));
    });

    it("gemini.json 이면 JSON 응답을 강제하고, 첨부는 inlineData 로 보낸다", async () => {
        mockClaude.mockRejectedValue(new Error("timeout"));
        await generateAiText(req({
            system: undefined,
            content: [{ type: "media", data: "IMG", mimeType: "image/jpeg" }, { type: "text", text: "판독" }],
            gemini: { json: true },
        }), KEYS);
        expect(geminiParts()).toEqual([{ inlineData: { data: "IMG", mimeType: "image/jpeg" } }, { text: "판독" }]);
        expect(mockGemini.mock.calls[0][0].config).toEqual({ responseMimeType: "application/json" });
    });

    it("거절(refusal)이면 Gemini 로", async () => {
        mockClaude.mockResolvedValue(claudeOk("", { stop_reason: "refusal", stop_details: { category: "cyber" } }));
        expectGemini(await generateAiText(req(), KEYS));
    });

    it("출력 한도(max_tokens)에 걸리면 잘린 응답 대신 Gemini 로", async () => {
        mockClaude.mockResolvedValue(claudeOk('{"draft": "잘린', { stop_reason: "max_tokens" }));
        expectGemini(await generateAiText(req(), KEYS));
    });

    it("빈 응답이면 Gemini 로", async () => {
        mockClaude.mockResolvedValue(claudeOk("   "));
        expectGemini(await generateAiText(req(), KEYS));
    });

    it("Claude 가 받지 않는 첨부(HEIC)면 Claude 를 부르지 않고 바로 Gemini 로", async () => {
        expectGemini(await generateAiText(req({ content: [{ type: "media", data: "X", mimeType: "image/heic" }] }), KEYS));
        expect(mockClaude).not.toHaveBeenCalled();
    });

    it("ANTHROPIC_API_KEY 가 비어 있으면 Claude 를 부르지 않는다", async () => {
        expectGemini(await generateAiText(req(), { anthropic: "", gemini: "gemini-test" }));
        expect(mockAnthropicCtor).not.toHaveBeenCalled();
    });

    it("키 오류는 console.error 로 남긴다", async () => {
        const AuthErr = (Anthropic as unknown as { AuthenticationError: new (m: string) => Error }).AuthenticationError;
        mockClaude.mockRejectedValue(new AuthErr("invalid x-api-key"));
        expectGemini(await generateAiText(req(), KEYS));
        expect(console.error).toHaveBeenCalledWith(expect.stringContaining("Gemini 로 대체"));
    });

    it("둘 다 실패하면 Gemini 오류를 던진다", async () => {
        mockClaude.mockRejectedValue(new Error("claude down"));
        mockGemini.mockRejectedValue(new Error("gemini down"));
        await expect(generateAiText(req(), KEYS)).rejects.toThrow("gemini down");
    });

    it("Gemini 키도 없으면 실패로 던진다", async () => {
        await expect(generateAiText(req(), { anthropic: "", gemini: "" })).rejects.toThrow("GEMINI_API_KEY");
    });
});
