/**
 * aiClient — 생성형 AI 호출 단일 창구 (Claude 우선, Gemini 대체)
 *
 * 앱의 AI 기능(AI 도우미·건의 답변 초안·증빙서류 판독)은 모두 이 모듈만 거친다.
 * 먼저 Anthropic Claude 를 부르고, 아래 중 하나면 같은 요청을 Google Gemini 로 다시 보낸다.
 *   - API 오류·타임아웃·인증 실패
 *   - 거절(stop_reason: "refusal") 또는 출력 한도 도달(max_tokens) — 응답이 잘렸을 수 있다
 *   - 빈 응답
 *   - Claude 가 받지 않는 첨부 형식(예: HEIC 이미지) — 보내 보기 전에 바로 Gemini 로
 *   - ANTHROPIC_API_KEY 값이 비어 있음
 *
 * 기능별 Claude 모델은 CLAUDE_MODELS 한 곳에서 정한다(2026-12 결정):
 *   - 증빙서류 판독: Opus — 판독 결과로 신청 거부·자동 승인이 갈리므로 정확도 우선. 건수는 적다.
 *   - 건의 답변 초안: Sonnet — 운영자가 검토해 보내는 문장 품질 + 첨부 이미지 이해.
 *   - AI 도우미: Haiku — FAQ 근거의 짧은 답변을 자주, 빠르게.
 *
 * 개인정보: 두 회사 모두 국외(미국) 이전이다. 보내는 항목이 바뀌면
 * src/components/auth/PrivacyPage.tsx 제3조·국외 이전 표와 PRIVACY_VERSION 을 함께 갱신할 것.
 */
import Anthropic from "@anthropic-ai/sdk";
import { GoogleGenAI } from "@google/genai";

/** 기능 → Claude 모델. 모델 ID 는 날짜 접미사 없이 그대로 쓴다. */
export const CLAUDE_MODELS = {
    orgDocumentOcr: "claude-opus-5-5",
    feedbackDraft: "claude-sonnet-5-5",
    askAI: "claude-haiku-5-5",
} as const;
export type AiTask = keyof typeof CLAUDE_MODELS;

/** 대체(보조) 모델 — Claude 실패 시에만 쓴다. */
export const GEMINI_FALLBACK_MODEL = "gemini-3.1-flash-lite";

/**
 * 기능별 Claude 호출 설정.
 * - effort: 생각 깊이·토큰 사용량. Opus 는 생각을 끌 수 없어 effort 로만 조절한다.
 * - thinking "off": 짧은 안내 답변(Haiku)은 생각 없이 바로 답하게 해 지연을 줄인다.
 * - maxTokens: 생각 토큰도 이 한도에 포함되므로 실제 답보다 넉넉히 잡는다.
 * - timeoutMs: 함수 timeoutSeconds 안에서 Gemini 재시도 시간을 남기도록 짧게 둔다.
 * - serverFallback: Opus·Sonnet 이 정책상 거절하면 Anthropic 서버가 같은 요청을 다른 Claude
 *   모델로 다시 돌린다(beta). 그래도 거절되면 우리 쪽에서 Gemini 로 넘어간다.
 */
const CLAUDE_TASK_CONFIG: Record<AiTask, {
    effort: "low" | "medium" | "high";
    thinking: "adaptive" | "off";
    maxTokens: number;
    timeoutMs: number;
    serverFallback: boolean;
}> = {
    orgDocumentOcr: { effort: "medium", thinking: "adaptive", maxTokens: 8000, timeoutMs: 60_000, serverFallback: true },
    feedbackDraft: { effort: "medium", thinking: "adaptive", maxTokens: 8000, timeoutMs: 45_000, serverFallback: true },
    askAI: { effort: "low", thinking: "off", maxTokens: 1000, timeoutMs: 15_000, serverFallback: false },
};

const SERVER_FALLBACK_BETA = "server-side-fallback-2026-07-01";

/** Claude 가 받는 첨부 형식 — 나머지는 Gemini 로 보낸다. */
const CLAUDE_IMAGE_TYPES = ["image/jpeg", "image/png", "image/gif", "image/webp"] as const;
type ClaudeImageType = (typeof CLAUDE_IMAGE_TYPES)[number];

export type AiInput =
    | { type: "text"; text: string }
    | { type: "media"; data: string; mimeType: string };

export interface AiRequest {
    task: AiTask;
    /** 로그 접두어 (예: "askAI") */
    logTag: string;
    /** 바뀌지 않는 지시문(규칙·FAQ 등). Claude 에서는 캐시해 반복 비용을 줄인다. */
    system?: string;
    /** 요청마다 달라지는 내용(질문·본문·첨부) — 순서대로 전달된다. */
    content: AiInput[];
    /** Gemini 대체 호출 설정 — 기존 동작을 그대로 유지하기 위한 값 */
    gemini?: { maxOutputTokens?: number; temperature?: number; json?: boolean };
}

export interface AiKeys {
    anthropic: string;
    gemini: string;
}

export interface AiResult {
    text: string;
    provider: "claude" | "gemini";
    model: string;
}

/** Claude 를 건너뛰고 Gemini 로 가야 하는 사유 (오류가 아니라 판단) */
class ClaudeSkip extends Error {}

function isClaudeImageType(mimeType: string): mimeType is ClaudeImageType {
    return (CLAUDE_IMAGE_TYPES as readonly string[]).includes(mimeType);
}

function toClaudeBlocks(content: AiInput[]): Anthropic.Beta.BetaContentBlockParam[] {
    return content.map((item): Anthropic.Beta.BetaContentBlockParam => {
        if (item.type === "text") return { type: "text", text: item.text };
        if (isClaudeImageType(item.mimeType)) {
            return { type: "image", source: { type: "base64", media_type: item.mimeType, data: item.data } };
        }
        if (item.mimeType === "application/pdf") {
            return { type: "document", source: { type: "base64", media_type: "application/pdf", data: item.data } };
        }
        throw new ClaudeSkip(`Claude 미지원 첨부 형식(${item.mimeType})`);
    });
}

async function callClaude(req: AiRequest, apiKey: string): Promise<AiResult> {
    if (!apiKey.trim()) throw new ClaudeSkip("ANTHROPIC_API_KEY 미설정");

    const model = CLAUDE_MODELS[req.task];
    const cfg = CLAUDE_TASK_CONFIG[req.task];
    const blocks = toClaudeBlocks(req.content);

    // SDK 자체 재시도는 끈다 — timeout 이 시도마다 적용돼 대기가 배로 늘어난다. 재시도 역할은 Gemini 대체가 한다.
    const client = new Anthropic({ apiKey, timeout: cfg.timeoutMs, maxRetries: 0 });
    const response = await client.beta.messages.create({
        model,
        max_tokens: cfg.maxTokens,
        ...(req.system
            ? { system: [{ type: "text" as const, text: req.system, cache_control: { type: "ephemeral" as const } }] }
            : {}),
        messages: [{ role: "user", content: blocks }],
        ...(cfg.thinking === "off" ? { thinking: { type: "disabled" as const } } : {}),
        output_config: { effort: cfg.effort },
        ...(cfg.serverFallback ? { betas: [SERVER_FALLBACK_BETA], fallbacks: "default" as const } : {}),
    });

    if (response.stop_reason === "refusal") {
        throw new Error(`Claude 거절 (category=${response.stop_details?.category ?? "unknown"})`);
    }
    if (response.stop_reason === "max_tokens") {
        throw new Error("Claude 출력 한도 도달 — 응답이 잘렸을 수 있음");
    }

    const text = response.content
        .filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === "text")
        .map((b) => b.text)
        .join("")
        .trim();
    if (!text) throw new Error("Claude 빈 응답");

    return { text, provider: "claude", model: response.model || model };
}

async function callGemini(req: AiRequest, apiKey: string): Promise<AiResult> {
    if (!apiKey.trim()) throw new Error("GEMINI_API_KEY 미설정");

    const parts: Array<{ text?: string; inlineData?: { data: string; mimeType: string } }> = [];
    if (req.system) parts.push({ text: req.system });
    for (const item of req.content) {
        parts.push(item.type === "text" ? { text: item.text } : { inlineData: { data: item.data, mimeType: item.mimeType } });
    }

    const config: { maxOutputTokens?: number; temperature?: number; responseMimeType?: string } = {};
    if (req.gemini?.maxOutputTokens) config.maxOutputTokens = req.gemini.maxOutputTokens;
    if (req.gemini?.temperature !== undefined) config.temperature = req.gemini.temperature;
    if (req.gemini?.json) config.responseMimeType = "application/json";

    const ai = new GoogleGenAI({ apiKey });
    const response = await ai.models.generateContent({
        model: GEMINI_FALLBACK_MODEL,
        contents: [{ role: "user", parts }],
        ...(Object.keys(config).length ? { config } : {}),
    });

    return { text: response.text?.trim() || "", provider: "gemini", model: GEMINI_FALLBACK_MODEL };
}

/**
 * Claude 로 생성하고, 실패하면 Gemini 로 대체한다.
 * 둘 다 실패하면 Gemini 쪽 오류를 던진다(호출자가 기존처럼 처리).
 * 반환 text 는 trim 된 문자열이며, Gemini 가 빈 응답을 주면 빈 문자열일 수 있다.
 */
export async function generateAiText(req: AiRequest, keys: AiKeys): Promise<AiResult> {
    try {
        const result = await callClaude(req, keys.anthropic);
        console.log(`[${req.logTag}] AI 응답: ${result.provider}/${result.model}`);
        return result;
    } catch (err: unknown) {
        const reason = err instanceof Error ? err.message : String(err);
        // 키 오류·권한 오류는 설정 문제라 Gemini 가 계속 대신 처리해도 아무도 모른다 — error 로 남겨 눈에 띄게 한다.
        const isConfigError =
            err instanceof Anthropic.AuthenticationError || err instanceof Anthropic.PermissionDeniedError;
        const log = isConfigError ? console.error : console.warn;
        log(`[${req.logTag}] Claude(${CLAUDE_MODELS[req.task]}) 사용 불가 → Gemini 로 대체: ${reason}`);
    }

    const result = await callGemini(req, keys.gemini);
    console.log(`[${req.logTag}] AI 응답: ${result.provider}/${result.model}`);
    return result;
}
