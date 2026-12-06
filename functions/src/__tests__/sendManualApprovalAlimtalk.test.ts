/**
 * sendManualApprovalAlimtalk — 수동 승인 알림톡(+ 이메일 폴백) 단위 테스트.
 *
 * Firestore·알림톡·이메일·Sentry 를 목킹해 실제 발송 없이 CI 에서 실행된다.
 *
 * 고정하는 보장:
 *  - superAdmin 만, 기관·전화번호·초대코드가 있어야 발송
 *  - 알림톡 실패 → 신청자 이메일로 폴백, 둘 다 실패하면 운영자 알림
 *  - Sentry·Discord(국외 채널)로 가는 오류 맥락과 로그에는 연락처·이메일을 마스킹해 보낸다
 */
type Doc = Record<string, unknown>;
const orgs = new Map<string, Doc>();
jest.mock("firebase-admin/firestore", () => ({
    getFirestore: () => ({
        doc: (p: string) => ({ get: async () => ({ exists: orgs.has(p), data: () => orgs.get(p) }) }),
    }),
}));
const mockAlimtalk = jest.fn();
jest.mock("../utils/sendAlimtalk", () => ({ sendApprovalAlimtalk: (...a: unknown[]) => mockAlimtalk(...a) }));
const mockEmail = jest.fn();
jest.mock("../utils/sendApprovalEmail", () => ({ sendApprovalEmailHelper: (...a: unknown[]) => mockEmail(...a) }));
const mockCaptureError = jest.fn();
const mockCaptureWarning = jest.fn();
jest.mock("../utils/sentry", () => ({
    captureError: (...a: unknown[]) => mockCaptureError(...a),
    captureWarning: (...a: unknown[]) => mockCaptureWarning(...a),
}));
jest.mock("../utils/secretParams", () => ({ ALIMTALK_PROXY_TOKEN: { value: () => "" }, GMAIL_APP_PASSWORD: { value: () => "" } }));

import fft from "firebase-functions-test";
import { sendManualApprovalAlimtalk } from "../utils/sendManualApprovalAlimtalk";

const testEnv = fft({ projectId: "demo-vehicle-log" });
const wrapped = testEnv.wrap(sendManualApprovalAlimtalk);

const superAdmin = { uid: "super-1", token: { role: "superAdmin" } };
const call = (data: Doc = { orgId: "org-a" }, auth: unknown = superAdmin) => wrapped({ data, auth } as never);
const PHONE = "010-1234-5678";
const EMAIL = "kim@example.org";

describe("sendManualApprovalAlimtalk", () => {
    afterAll(() => testEnv.cleanup());
    beforeEach(() => {
        orgs.clear();
        jest.clearAllMocks();
        orgs.set("organizations/org-a", {
            name: "행복복지관", applicantName: "김신청", applicantPhone: PHONE, applicantEmail: EMAIL, inviteCode: "AB12CD",
        });
        mockAlimtalk.mockResolvedValue({ success: true, message: "발송 완료" });
        mockEmail.mockResolvedValue({ success: true });
        jest.spyOn(console, "log").mockImplementation(() => undefined);
        jest.spyOn(console, "warn").mockImplementation(() => undefined);
    });

    describe("권한·입력", () => {
        it("로그인하지 않으면 거부한다", async () => {
            await expect(wrapped({ data: { orgId: "org-a" } } as never)).rejects.toMatchObject({ code: "unauthenticated" });
        });

        it("superAdmin 이 아니면 거부한다", async () => {
            await expect(call(undefined, { uid: "a", token: { role: "admin" } })).rejects.toMatchObject({ code: "permission-denied" });
            expect(mockAlimtalk).not.toHaveBeenCalled();
        });

        it("orgId 가 없으면 거부한다", async () => {
            await expect(call({})).rejects.toMatchObject({ code: "invalid-argument" });
        });

        it("기관이 없으면 not-found", async () => {
            await expect(call({ orgId: "nope" })).rejects.toMatchObject({ code: "not-found" });
        });

        it.each([
            ["전화번호", { applicantPhone: "" }, "전화번호"],
            ["초대코드", { inviteCode: "" }, "초대코드"],
        ])("%s가 없으면 발송하지 않고 이유를 돌려준다", async (_l, patch, msg) => {
            orgs.set("organizations/org-a", { ...orgs.get("organizations/org-a"), ...patch });
            const result = await call();
            expect(result).toMatchObject({ success: false, message: expect.stringContaining(msg) });
            expect(mockAlimtalk).not.toHaveBeenCalled();
        });
    });

    describe("발송", () => {
        it("신청자에게 승인 알림톡을 보낸다", async () => {
            const result = await call();
            expect(mockAlimtalk).toHaveBeenCalledWith(PHONE, "김신청", "행복복지관", "AB12CD");
            expect(result).toEqual({ success: true, message: "발송 완료" });
            expect(mockEmail).not.toHaveBeenCalled();
        });

        it("신청자 이름이 없으면 기관명으로 보낸다", async () => {
            orgs.set("organizations/org-a", { ...orgs.get("organizations/org-a"), applicantName: "" });
            await call();
            expect(mockAlimtalk).toHaveBeenCalledWith(PHONE, "행복복지관", "행복복지관", "AB12CD");
        });

        it("알림톡이 실패하면 신청자 이메일로 폴백한다", async () => {
            mockAlimtalk.mockResolvedValue({ success: false, code: "-99", message: "템플릿 불일치" });

            const result = await call();

            expect(mockEmail).toHaveBeenCalledWith(EMAIL, "행복복지관", "AB12CD", "김신청");
            expect(result).toMatchObject({ success: true, fallbackUsed: "email" });
        });

        it("알림톡·이메일이 모두 실패하면 운영자에게 알리고 실패를 돌려준다", async () => {
            mockAlimtalk.mockResolvedValue({ success: false, code: "-99", message: "x" });
            mockEmail.mockResolvedValue({ success: false, message: "SMTP 535" });

            const result = await call();

            expect(result).toMatchObject({ success: false, message: expect.stringContaining("SMTP 535") });
            expect(mockCaptureError).toHaveBeenCalledTimes(1);
        });

        it("알림톡이 실패했는데 이메일도 없으면 실패를 돌려준다", async () => {
            orgs.set("organizations/org-a", { ...orgs.get("organizations/org-a"), applicantEmail: "" });
            mockAlimtalk.mockResolvedValue({ success: false, message: "x" });

            const result = await call();

            expect(result).toMatchObject({ success: false, message: expect.stringContaining("이메일") });
            expect(mockEmail).not.toHaveBeenCalled();
        });
    });

    describe("개인정보 — 국외 채널·로그 마스킹", () => {
        beforeEach(() => {
            mockAlimtalk.mockResolvedValue({ success: false, code: "-99", message: "x" });
            mockEmail.mockResolvedValue({ success: false, message: "SMTP 535" });
        });

        it("Sentry 경고·오류 맥락에 전화번호·이메일 원문이 없다", async () => {
            await call();

            const contexts = [...mockCaptureWarning.mock.calls, ...mockCaptureError.mock.calls].map(c => JSON.stringify(c[1]));
            expect(contexts).toHaveLength(2);
            for (const ctx of contexts) {
                expect(ctx).not.toContain(EMAIL);
                expect(ctx).not.toContain("1234-5678");
                expect(ctx).not.toContain("01012345678");
            }
            expect(mockCaptureWarning.mock.calls[0][1]).toMatchObject({ applicantPhone: "010****78", applicantEmail: "ki***@example.org" });
        });

        it("로그에 이메일 원문을 남기지 않는다", async () => {
            const logSpy = jest.spyOn(console, "log");
            await call();
            for (const args of logSpy.mock.calls) expect(args.join(" ")).not.toContain(EMAIL);
        });
    });
});
