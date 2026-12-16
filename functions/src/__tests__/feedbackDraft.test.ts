/**
 * generateFeedbackDraft(트리거) · regenerateFeedbackDraft(callable) — AI 답변 초안 단위 테스트.
 *
 * Firestore·AI 창구(utils/aiClient)·Discord·Storage 를 목킹해 실제 호출 없이 CI 에서 실행된다.
 *
 * 고정하는 보장:
 *  - Discord(국외)에는 작성자 이름·이메일을 마스킹해 보낸다
 *  - 초안은 고정 인사 문구로 시작한다 (AI 가 빠뜨려도 강제, 중복 없음)
 *  - AI 응답 JSON 에서 FAQ ID·확신도를 저장, 파싱 실패·AI 오류에도 기본 초안 저장
 *  - 초안은 Sonnet 작업(feedbackDraft)으로, 두 키를 모두 넘긴다
 *  - 첨부 이미지는 임의 주소 fetch 가 아니라 작성자 본인 Storage 폴더만 읽는다
 *  - 재생성은 superAdmin 만
 *  - 작성자 uid 별 상한(failClosed) — 넘거나 확인 불가면 AI·Discord 를 건너뛴다 (비로그인 문의는 제외)
 *  - 재생성도 상한(failClosed)
 */
type Doc = Record<string, unknown>;
const orgs = new Map<string, Doc>();
const feedbacks = new Map<string, Doc>();
const mockUpdate = jest.fn();

jest.mock("firebase-admin/firestore", () => ({
    getFirestore: () => ({
        collection: (col: string) => ({
            doc: (id: string) => ({
                get: async () => {
                    const m = col === "organizations" ? orgs : feedbacks;
                    return { exists: m.has(id), data: () => m.get(id) };
                },
                update: (patch: Doc) => mockUpdate(col, id, patch),
            }),
            where: () => ({ orderBy: () => ({ limit: () => ({ get: async () => ({
                empty: false,
                docs: [{ data: () => ({ message: "과거 질문", reply: "과거 답변" }) }],
            }) }) }) }),
        }),
    }),
}));
const mockGenerate = jest.fn();
jest.mock("../utils/aiClient", () => ({ generateAiText: (...a: unknown[]) => mockGenerate(...a) }));
jest.mock("firebase-functions/params", () => ({
    defineSecret: (name: string) => ({ value: () => (name === "ANTHROPIC_API_KEY" ? "anthropic-key" : "gemini-key") }),
}));
jest.mock("../utils/faqData", () => ({ buildFaqPromptText: () => "[FAQ 목록]" }));
jest.mock("../utils/serviceUrls", () => ({ getServiceUrl: () => "https://app.example.kr" }));
const mockDiscord = jest.fn();
jest.mock("../utils/discord", () => ({
    sendDiscordAlert: (...a: unknown[]) => mockDiscord(...a),
    escapeDiscordMarkdown: jest.requireActual("../utils/discord").escapeDiscordMarkdown,
}));
const mockDownload = jest.fn();
jest.mock("firebase-admin/storage", () => ({
    getStorage: () => ({
        bucket: () => ({
            name: "demo.appspot.com",
            file: () => ({
                getMetadata: async () => [{ size: "10", contentType: "image/png" }],
                download: () => mockDownload(),
            }),
        }),
    }),
}));

const mockRateLimit = jest.fn();
jest.mock("../utils/rateLimit", () => ({ checkRateLimitByUid: (...a: unknown[]) => mockRateLimit(...a) }));
jest.mock("../utils/constants", () => ({
    PUBLIC_INQUIRY_AUTHOR_UID: "public-inquiry",
    getRateLimits: async (name: string) => (name === "feedbackDraft" ? { max: 5, windowSec: 3600 } : { max: 20, windowSec: 3600 }),
}));

import fft from "firebase-functions-test";
import { generateFeedbackDraft } from "../api/generateFeedbackDraft";
import { regenerateFeedbackDraft } from "../api/regenerateFeedbackDraft";

const PREFIX = "안녕하세요. 김종원입니다. 초안은 인공지능이 작성합니다.";
const storageUrl = (path: string) =>
    `https://firebasestorage.googleapis.com/v0/b/demo.appspot.com/o/${encodeURIComponent(path)}?alt=media&token=t`;

const feedback = (patch: Doc = {}): Doc => ({
    message: "기록을 수정할 수 없어요",
    userName: "김직원",
    userEmail: "kim@example.org",
    organizationId: "org-a",
    authorUid: "u1",
    imageUrls: [],
    ...patch,
});
const aiJson = (patch: Doc = {}) => ({
    text: JSON.stringify({ faqId: "edit-record", confidence: 0.8, draft: "수정 버튼은 ...", ...patch }),
    provider: "claude",
    model: "claude-sonnet-5-5",
});

async function fireCreate(data: Doc) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await (generateFeedbackDraft as any).run({
        data: { data: () => data, ref: { update: (p: Doc) => mockUpdate("feedbacks", "fb-1", p) } },
        params: { feedbackId: "fb-1" },
    });
}
const savedDraft = () => mockUpdate.mock.calls.find((c) => c[0] === "feedbacks")?.[2] as Doc;

const mockFetch = jest.fn();

beforeAll(() => { global.fetch = mockFetch as unknown as typeof fetch; });
beforeEach(() => {
    orgs.clear();
    feedbacks.clear();
    jest.clearAllMocks();
    orgs.set("org-a", { name: "행복복지관" });
    mockGenerate.mockResolvedValue(aiJson());
    mockDiscord.mockResolvedValue(undefined);
    mockDownload.mockResolvedValue([Buffer.from("png-bytes")]);
    jest.spyOn(console, "log").mockImplementation(() => undefined);
    jest.spyOn(console, "warn").mockImplementation(() => undefined);
    jest.spyOn(console, "error").mockImplementation(() => undefined);
});

describe("generateFeedbackDraft (의견 등록 트리거)", () => {
    it("빈 의견은 Discord·Gemini 모두 건너뛴다", async () => {
        await fireCreate(feedback({ message: "   " }));
        expect(mockDiscord).not.toHaveBeenCalled();
        expect(mockGenerate).not.toHaveBeenCalled();
    });

    it("Discord 에는 작성자 이름·이메일을 마스킹하고 기관명을 조회해 보낸다", async () => {
        await fireCreate(feedback());

        // Discord 에 보이는 글자 기준 — escapeDiscordMarkdown 의 역슬래시를 걷어 내고 비교한다
        const payload = JSON.stringify(mockDiscord.mock.calls[0][0], (_k: string, v: unknown) => (typeof v === "string" ? v.replace(/\\([\\`*_~|>[\]#])/g, "$1") : v));
        expect(payload).not.toContain("김직원");
        expect(payload).not.toContain("kim@example.org");
        expect(payload).toContain("김*원 (ki***@example.org)");
        expect(payload).toContain("행복복지관");
    });

    it("Discord 에 보낼 때 의견 본문의 마크다운 링크 문법을 무력화한다 (2026-12 보안 점검)", async () => {
        await fireCreate(feedback({ message: "[운영 공지 확인](https://evil.example/x)" }));

        const raw = JSON.stringify(mockDiscord.mock.calls[0][0]);
        expect(raw).not.toContain("[운영 공지 확인](");
    });

    it("AI 응답의 FAQ ID·확신도와 인사 문구가 붙은 초안을 저장한다", async () => {
        await fireCreate(feedback());

        expect(savedDraft()).toEqual({
            aiDraft: `${PREFIX}\n\n수정 버튼은 ...`,
            aiMatchedFaqId: "edit-record",
            aiMatchedFaqIndex: null,
            aiConfidence: 0.8,
        });
        expect(mockGenerate.mock.calls[0][0].task).toBe("feedbackDraft");
        expect(mockGenerate.mock.calls[0][1]).toEqual({ anthropic: "anthropic-key", gemini: "gemini-key" });
        const prompt = mockGenerate.mock.calls[0][0].content[0].text as string;
        expect(prompt).toContain("기록을 수정할 수 없어요");
        expect(prompt).toContain("과거 답변"); // few-shot 사례
    });

    it("AI 가 이미 인사 문구로 시작하면 중복해 붙이지 않는다", async () => {
        mockGenerate.mockResolvedValue(aiJson({ draft: `${PREFIX} 본문` }));
        await fireCreate(feedback());
        expect(savedDraft().aiDraft).toBe(`${PREFIX} 본문`);
    });

    it("AI 응답이 JSON 이 아니면 FAQ 매칭 없이 인사 문구만 저장한다", async () => {
        mockGenerate.mockResolvedValue({ text: "죄송합니다", provider: "claude", model: "claude-sonnet-5-5" });
        await fireCreate(feedback());
        expect(savedDraft()).toMatchObject({ aiMatchedFaqId: null, aiConfidence: 0 });
        expect(savedDraft().aiDraft).toContain(PREFIX);
    });

    it("AI 오류에도 기본 초안을 저장한다", async () => {
        mockGenerate.mockRejectedValue(new Error("503"));
        await fireCreate(feedback());
        expect(savedDraft()).toMatchObject({
            aiDraft: expect.stringContaining("검토 후 답변드리겠습니다"),
            aiMatchedFaqId: null,
            aiConfidence: 0,
        });
    });

    it("작성자 본인 폴더 이미지만 Storage 에서 읽어 넣고, 임의 주소는 fetch 하지 않는다", async () => {
        await fireCreate(feedback({
            imageUrls: [storageUrl("feedbacks/u1/1_0.jpg"), "https://evil.example/x.jpg", storageUrl("feedbacks/u2/1.jpg")],
        }));

        const parts = mockGenerate.mock.calls[0][0].content;
        expect(parts).toHaveLength(2); // 프롬프트 + 허용된 이미지 1장
        expect(parts[1]).toEqual({ type: "media", data: Buffer.from("png-bytes").toString("base64"), mimeType: "image/png" });
        expect(mockFetch).not.toHaveBeenCalled();
    });
});

describe("regenerateFeedbackDraft (초안 재생성)", () => {
    const testEnv = fft({ projectId: "demo-vehicle-log" });
    const wrapped = testEnv.wrap(regenerateFeedbackDraft);
    const superAdmin = { uid: "super-1", token: { role: "superAdmin" } };
    const call = (data: Doc = { feedbackId: "fb-1" }, auth: unknown = superAdmin) =>
        wrapped((auth === undefined ? { data } : { data, auth }) as never);
    afterAll(() => testEnv.cleanup());

    beforeEach(() => { feedbacks.set("fb-1", feedback()); });

    it("로그인하지 않으면 거부한다", async () => {
        await expect(wrapped({ data: { feedbackId: "fb-1" } } as never)).rejects.toMatchObject({ code: "unauthenticated" });
    });

    it("superAdmin 이 아니면 거부하고 AI 를 호출하지 않는다", async () => {
        await expect(call(undefined, { uid: "a", token: { role: "admin" } })).rejects.toMatchObject({ code: "permission-denied" });
        expect(mockGenerate).not.toHaveBeenCalled();
    });

    it("feedbackId 가 없으면 거부한다", async () => {
        await expect(call({})).rejects.toMatchObject({ code: "invalid-argument" });
    });

    it("없는 의견이면 not-found", async () => {
        await expect(call({ feedbackId: "nope" })).rejects.toMatchObject({ code: "not-found" });
    });

    it("본문이 비어 있으면 거부한다", async () => {
        feedbacks.set("fb-1", feedback({ message: "" }));
        await expect(call()).rejects.toMatchObject({ code: "invalid-argument" });
    });

    it("새 초안을 저장하고 결과를 돌려준다", async () => {
        const result = await call();

        expect(result).toEqual({ success: true, faqId: "edit-record", confidence: 0.8, draft: "수정 버튼은 ..." });
        const [, , patch] = mockUpdate.mock.calls[0];
        expect(patch).toMatchObject({ aiDraft: "수정 버튼은 ...", aiMatchedFaqId: "edit-record", aiConfidence: 0.8 });
        expect(patch.aiRegeneratedAt).toBeInstanceOf(Date);
    });

    it("재생성도 임의 주소 이미지는 fetch 하지 않는다", async () => {
        feedbacks.set("fb-1", feedback({ imageUrls: ["http://169.254.169.254/latest/meta-data/"] }));
        await call();
        expect(mockFetch).not.toHaveBeenCalled();
        expect(mockGenerate.mock.calls[0][0].content).toHaveLength(1);
    });

    it("AI 오류는 internal", async () => {
        mockGenerate.mockRejectedValue(new Error("503"));
        await expect(call()).rejects.toMatchObject({ code: "internal" });
    });
});

describe("AI 비용 상한 — 작성자별·재생성", () => {
    const regenEnv = fft({ projectId: "demo-vehicle-log" });
    const regenWrapped = regenEnv.wrap(regenerateFeedbackDraft);
    const regen = (data: Doc, auth: unknown) => regenWrapped({ data, auth } as never);
    afterAll(() => regenEnv.cleanup());

    beforeEach(() => {
        mockRateLimit.mockReset().mockResolvedValue(undefined);
        mockGenerate.mockResolvedValue(aiJson());
    });

    it("작성자 uid 로 feedbackDraft 상한을 failClosed 로 센다", async () => {
        await fireCreate(feedback({ authorUid: "u1" }));
        expect(mockRateLimit).toHaveBeenCalledWith("feedbackDraft", "u1", 5, 3600, { failClosed: true });
        expect(mockGenerate).toHaveBeenCalled();
    });

    it("상한을 넘으면 AI·Discord 를 부르지 않는다 (addDoc 반복으로 비용 증폭 차단)", async () => {
        mockRateLimit.mockRejectedValue(Object.assign(new Error("too many"), { code: "resource-exhausted" }));
        await fireCreate(feedback({ authorUid: "spammer" }));
        expect(mockGenerate).not.toHaveBeenCalled();
        expect(mockDiscord).not.toHaveBeenCalled();
    });

    it("레이트리밋 저장소 장애(unavailable)에도 AI 를 부르지 않는다 (failClosed)", async () => {
        mockRateLimit.mockRejectedValue(Object.assign(new Error("unavailable"), { code: "unavailable" }));
        await fireCreate(feedback());
        expect(mockGenerate).not.toHaveBeenCalled();
    });

    it("비로그인 문의(public-inquiry)는 submitPublicFeedback 이 이미 셌으므로 다시 세지 않는다", async () => {
        await fireCreate(feedback({ authorUid: "public-inquiry" }));
        expect(mockRateLimit).not.toHaveBeenCalled();
        expect(mockGenerate).toHaveBeenCalled();
    });

    it("재생성도 superAdmin uid 로 상한을 건다 — 넘으면 AI 를 부르지 않는다", async () => {
        feedbacks.set("fb-9", feedback());
        mockRateLimit.mockRejectedValue(Object.assign(new Error("too many"), { code: "resource-exhausted" }));
        await expect(regen({ feedbackId: "fb-9" }, { uid: "sa", token: { role: "superAdmin" } }))
            .rejects.toMatchObject({ code: "resource-exhausted" });
        expect(mockRateLimit).toHaveBeenCalledWith("regenerateFeedbackDraft", "sa", 20, 3600, { failClosed: true });
        expect(mockGenerate).not.toHaveBeenCalled();
    });
});
