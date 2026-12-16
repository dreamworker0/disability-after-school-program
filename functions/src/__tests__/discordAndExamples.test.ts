/**
 * 2026-12 보안 점검(낮음) — Discord 알림의 서식 무력화·멘션 금지,
 * 건의 답변 초안에 넣는 과거 사례에서 다른 사용자의 의견 원문·연락처를 빼는 것.
 */
import { jest, describe, it, expect, beforeEach, afterEach } from "@jest/globals";
import type { Firestore } from "firebase-admin/firestore";

jest.mock("firebase-functions/logger", () => ({ warn: jest.fn(), error: jest.fn() }));

describe("escapeDiscordMarkdown", () => {
    it("마크다운 링크·강조·인용 문자 앞에 역슬래시를 붙인다", async () => {
        const { escapeDiscordMarkdown } = await import("../utils/discord");
        expect(escapeDiscordMarkdown("[승인](https://evil.example)")).toBe("\\[승인\\](https://evil.example)");
        expect(escapeDiscordMarkdown("**굵게** _기울임_ ~~취소~~ `코드` > 인용 ||가림|| # 제목")).toBe(
            "\\*\\*굵게\\*\\* \\_기울임\\_ \\~\\~취소\\~\\~ \\`코드\\` \\> 인용 \\|\\|가림\\|\\| \\# 제목"
        );
    });

    it("평범한 한글 기관명은 그대로 둔다", async () => {
        const { escapeDiscordMarkdown } = await import("../utils/discord");
        expect(escapeDiscordMarkdown("행복복지관 (사회복지법인)")).toBe("행복복지관 (사회복지법인)");
    });
});

describe("sendDiscordAlert", () => {
    const fetchMock = jest.fn<typeof fetch>();

    beforeEach(() => {
        jest.resetModules();
        process.env.DISCORD_WEBHOOK_URL = "https://discord.example/webhook";
        fetchMock.mockResolvedValue({ ok: true } as Response);
        global.fetch = fetchMock as unknown as typeof fetch;
    });

    afterEach(() => {
        delete process.env.DISCORD_WEBHOOK_URL;
    });

    it("어떤 멘션도 울리지 않도록 allowed_mentions 를 비워 보낸다", async () => {
        const { sendDiscordAlert } = await import("../utils/discord");
        await sendDiscordAlert({ title: "t", description: "@everyone 확인" });

        const body = JSON.parse(String(fetchMock.mock.calls[0][1]?.body));
        expect(body.allowed_mentions).toEqual({ parse: [] });
    });
});

describe("feedbackExamples", () => {
    const fakeDb = (docs: Record<string, unknown>[]): Firestore => {
        const query = {
            where: () => query,
            orderBy: () => query,
            limit: () => query,
            get: async () => ({ empty: docs.length === 0, docs: docs.map((d) => ({ data: () => d })) }),
        };
        return { collection: () => query } as unknown as Firestore;
    };

    it("다른 사용자의 의견 원문은 넣지 않고, 답변 속 이메일·전화번호는 가린다", async () => {
        const { buildPastExamplesText } = await import("../utils/feedbackExamples");
        const text = await buildPastExamplesText(
            fakeDb([
                {
                    message: "홍길동입니다. 010-1234-5678 로 연락 주세요",
                    reply: "안녕하세요. hong@example.org 또는 010-1234-5678 로 안내드렸습니다.",
                },
            ])
        );

        expect(text).not.toContain("홍길동");
        expect(text).not.toContain("hong@example.org");
        expect(text).not.toContain("1234-5678");
        expect(text).toContain("[이메일]");
        expect(text).toContain("[전화번호]");
        expect(text).toContain("안내드렸습니다");
    });

    it("답변이 없으면 빈 문자열을 돌려준다", async () => {
        const { buildPastExamplesText } = await import("../utils/feedbackExamples");
        expect(await buildPastExamplesText(fakeDb([]))).toBe("");
        expect(await buildPastExamplesText(fakeDb([{ message: "질문만", reply: "" }]))).toBe("");
    });

    it("답변 하나는 600자까지만 넣는다", async () => {
        const { buildPastExamplesText } = await import("../utils/feedbackExamples");
        const text = await buildPastExamplesText(fakeDb([{ reply: "가".repeat(2000) }]));
        expect(text).toContain("가".repeat(600));
        expect(text).not.toContain("가".repeat(601));
    });
});
