/**
 * submitPublicFeedback — 비로그인 공개 문의 단위 테스트.
 *
 * 저장 후 generateFeedbackDraft 트리거가 Gemini 초안 + Discord 를 발화하므로, 이 함수가 사실상
 * 비용 증폭의 입구다. Firestore·레이트리밋을 목킹해 에뮬레이터 없이 CI(`npm test`)에서 실행된다.
 *
 * 고정하는 보장:
 *  - 필수값·타입 검증 (비문자열 페이로드는 500 이 아니라 invalid-argument)
 *  - 입력 길이 상한 — Admin SDK 쓰기라 firestore.rules 길이 제한을 거치지 않는다
 *  - '/' 가 든 이메일 거부 — 레이트리밋 문서 ID 경로 오류로 fail-open 되던 우회로
 *  - 레이트리밋: 이메일 → IP → 전역 3겹(failClosed), 좁은 키에서 거부되면 전역을 소비하지 않는다
 */
import { HttpsError } from "firebase-functions/v2/https";

const mockAdd = jest.fn();
jest.mock("firebase-admin/firestore", () => ({
    getFirestore: () => ({ collection: () => ({ add: mockAdd }) }),
    FieldValue: { serverTimestamp: () => "SERVER_TS" },
}));

const mockRateLimit = jest.fn();
const mockGlobalRateLimit = jest.fn();
jest.mock("../utils/rateLimit", () => ({
    checkRateLimitByUid: (...a: unknown[]) => mockRateLimit(...a),
    checkGlobalRateLimit: (...a: unknown[]) => mockGlobalRateLimit(...a),
    clientIpOf: jest.requireActual("../utils/rateLimit").clientIpOf,
}));
// Remote Config 를 건드리지 않고 기본 한도를 쓴다
jest.mock("../utils/constants", () => {
    const actual = jest.requireActual("../utils/constants");
    return { ...actual, getRateLimits: async (name: keyof typeof actual.DEFAULT_RATE_LIMITS) => actual.DEFAULT_RATE_LIMITS[name] };
});

import fft from "firebase-functions-test";
import { submitPublicFeedback, PUBLIC_FEEDBACK_MAX_LENGTH } from "../api/submitPublicFeedback";
import { PUBLIC_INQUIRY_AUTHOR_UID } from "../utils/constants";

const testEnv = fft({ projectId: "demo-public-feedback" });
const wrapped = testEnv.wrap(submitPublicFeedback);

const RAW_REQUEST = { headers: { "x-forwarded-for": "203.0.113.9, 10.0.0.1" } };
const FAIL_CLOSED = { failClosed: true };
const payload = (patch: Record<string, unknown> = {}) => ({
    userName: " 홍길동 ",
    userEmail: "  Visitor@Example.org ",
    message: " 이용 요금이 궁금합니다 ",
    ...patch,
});
const call = (data: Record<string, unknown> = payload()) => wrapped({ data, rawRequest: RAW_REQUEST } as never);

const expectInvalid = async (data: Record<string, unknown>) => {
    await expect(call(data)).rejects.toMatchObject({ code: "invalid-argument" });
    expect(mockRateLimit).not.toHaveBeenCalled();
    expect(mockAdd).not.toHaveBeenCalled();
};

describe("submitPublicFeedback", () => {
    beforeEach(() => {
        jest.clearAllMocks();
        mockRateLimit.mockResolvedValue(undefined);
        mockGlobalRateLimit.mockResolvedValue(undefined);
        mockAdd.mockResolvedValue({ id: "fb-1" });
    });

    afterAll(() => testEnv.cleanup());

    it("정상 문의를 다듬어 저장한다", async () => {
        await expect(call()).resolves.toEqual({ success: true });
        expect(mockAdd).toHaveBeenCalledWith(expect.objectContaining({
            type: "inquiry",
            authorUid: PUBLIC_INQUIRY_AUTHOR_UID,
            userName: "홍길동",
            userEmail: "visitor@example.org",
            message: "이용 요금이 궁금합니다",
            content: "이용 요금이 궁금합니다",
            status: "unread",
        }));
    });

    describe("입력 검증", () => {
        it.each([
            ["이름 누락", { userName: "  " }],
            ["이메일 형식 오류", { userEmail: "not-an-email" }],
            ["본문 누락", { message: "   " }],
            ["비문자열 이름", { userName: { $gt: "" } }],
            ["비문자열 본문", { message: ["a", "b"] }],
            ["'/' 가 든 이메일 (레이트리밋 경로 우회)", { userEmail: "a/b@example.org" }],
        ])("%s 는 invalid-argument", async (_label, patch) => {
            await expectInvalid(payload(patch));
        });

        it.each([
            ["이름", { userName: "가".repeat(PUBLIC_FEEDBACK_MAX_LENGTH.userName + 1) }],
            ["이메일", { userEmail: `${"a".repeat(PUBLIC_FEEDBACK_MAX_LENGTH.userEmail)}@example.org` }],
            ["본문", { message: "가".repeat(PUBLIC_FEEDBACK_MAX_LENGTH.message + 1) }],
        ])("%s 길이 상한을 넘으면 저장하지 않는다", async (_label, patch) => {
            await expectInvalid(payload(patch));
        });

        it("본문은 상한 길이까지 허용한다", async () => {
            await expect(call(payload({ message: "가".repeat(PUBLIC_FEEDBACK_MAX_LENGTH.message) }))).resolves.toEqual({ success: true });
        });

        it("data 자체가 없어도 500 이 아니라 invalid-argument", async () => {
            await expect(wrapped({ rawRequest: RAW_REQUEST } as never)).rejects.toMatchObject({ code: "invalid-argument" });
        });
    });

    describe("레이트리밋", () => {
        it("이메일 → IP → 전역 순서로 failClosed 로 센다", async () => {
            await call();
            expect(mockRateLimit).toHaveBeenNthCalledWith(1, "submitPublicFeedback", "visitor@example.org", 5, 3600, FAIL_CLOSED);
            expect(mockRateLimit).toHaveBeenNthCalledWith(2, "submitPublicFeedbackIp", "203.0.113.9", 10, 3600, FAIL_CLOSED);
            expect(mockGlobalRateLimit).toHaveBeenCalledWith("submitPublicFeedback", 100, 86400, FAIL_CLOSED);
            expect(mockRateLimit.mock.invocationCallOrder[1]).toBeLessThan(mockGlobalRateLimit.mock.invocationCallOrder[0]);
        });

        it("IP 한도에 걸리면 전역 카운터를 소비하지 않고 저장도 하지 않는다", async () => {
            mockRateLimit.mockImplementation(async (name: string) => {
                if (name === "submitPublicFeedbackIp") throw new HttpsError("resource-exhausted", "요청이 너무 많습니다.");
            });
            await expect(call()).rejects.toMatchObject({ code: "resource-exhausted" });
            expect(mockGlobalRateLimit).not.toHaveBeenCalled();
            expect(mockAdd).not.toHaveBeenCalled();
        });

        it("전역 한도에 걸리면 저장하지 않는다", async () => {
            mockGlobalRateLimit.mockRejectedValue(new HttpsError("resource-exhausted", "요청이 몰려"));
            await expect(call()).rejects.toMatchObject({ code: "resource-exhausted" });
            expect(mockAdd).not.toHaveBeenCalled();
        });
    });

    it("저장 실패는 internal 로 감싼다", async () => {
        mockAdd.mockRejectedValue(new Error("firestore down"));
        await expect(call()).rejects.toMatchObject({ code: "internal" });
    });
});
