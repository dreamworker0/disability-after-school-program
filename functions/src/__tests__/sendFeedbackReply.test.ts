/**
 * sendFeedbackReply — 슈퍼관리자 답변 발송 단위 테스트.
 *
 * Firestore·푸시·nodemailer 를 목킹해 에뮬레이터 없이 CI(`npm test`)에서 실행된다.
 *
 * 고정하는 보장:
 *  - superAdmin 만, 필수값 검증, 이미 답변한 의견은 중복 발송 차단
 *  - 로그인 사용자 건의: 푸시 미리보기는 마크다운 기호를 걷은 평문(80자), 알림함에는 원문
 *  - 비로그인 공개 문의: 가짜 UID("public-inquiry")로 푸시·알림을 만들지 않고 남긴 이메일로 답변 메일
 *  - 답변 메일은 서식을 HTML 로 그리되 글자는 이스케이프, 문의 본문은 싣지 않는다(피싱 경로 차단)
 *  - 메일 설정이 없거나 발송이 실패해도 답변 저장은 유지하고 emailSent:false 로 알린다
 */
const mockGet = jest.fn();
const mockUpdate = jest.fn();
jest.mock("firebase-admin/firestore", () => ({
    getFirestore: () => ({
        collection: () => ({ doc: () => ({ get: mockGet, update: mockUpdate }) }),
    }),
    FieldValue: { serverTimestamp: () => "SERVER_TS" },
}));

const mockPush = jest.fn();
const mockInApp = jest.fn();
jest.mock("../utils/sendNotification", () => ({
    sendPushToUser: (...a: unknown[]) => mockPush(...a),
    createInAppNotification: (...a: unknown[]) => mockInApp(...a),
}));

const mockSendMail = jest.fn();
jest.mock("nodemailer", () => ({ createTransport: () => ({ sendMail: (...a: unknown[]) => mockSendMail(...a) }) }));
jest.mock("../utils/secretParams", () => ({ GMAIL_APP_PASSWORD: { value: () => "" } }));

import fft from "firebase-functions-test";
import { sendFeedbackReply } from "../utils/sendFeedbackReply";

const testEnv = fft({ projectId: "demo-feedback-reply" });
const wrapped = testEnv.wrap(sendFeedbackReply);

const superAdmin = { uid: "super-1", token: { role: "superAdmin" } };
const REPLY = "**반영했습니다**\n- 첫째 [안내](https://a.kr/guide)\n- <script>x</script>";

const DATA = { feedbackId: "fb-1", replyText: REPLY };
const call = (data: Record<string, unknown> = DATA, auth: unknown = superAdmin) => wrapped({ data, auth } as never);
// 인증 없는 호출은 auth 키를 아예 빼야 한다(undefined 를 넘기면 기본 인증이 들어간다)
const callWithoutAuth = () => wrapped({ data: DATA } as never);

const givenFeedback = (doc: Record<string, unknown> | null) =>
    mockGet.mockResolvedValue({ exists: doc !== null, data: () => doc });

const MEMBER_FEEDBACK = { authorUid: "user-1", organizationId: "org-1", message: "질문", status: "unread" };
const PUBLIC_INQUIRY = {
    type: "inquiry",
    authorUid: "public-inquiry",
    userName: "<b>홍길동</b>",
    userEmail: "visitor@example.org",
    message: "[여기서 로그인](https://evil.example) 하세요",
    status: "unread",
};

describe("sendFeedbackReply", () => {
    const env = { ...process.env };
    afterAll(() => { process.env = env; testEnv.cleanup(); });
    beforeEach(() => {
        jest.clearAllMocks();
        process.env.GMAIL_USER = "noreply@example.kr";
        process.env.GMAIL_APP_PASSWORD = "app-pass";
        mockUpdate.mockResolvedValue(undefined);
        mockPush.mockResolvedValue(undefined);
        mockInApp.mockResolvedValue(undefined);
        mockSendMail.mockResolvedValue({});
        jest.spyOn(console, "log").mockImplementation(() => undefined);
        jest.spyOn(console, "warn").mockImplementation(() => undefined);
        jest.spyOn(console, "error").mockImplementation(() => undefined);
    });

    describe("권한·입력", () => {
        it("로그인하지 않으면 거부한다", async () => {
            await expect(callWithoutAuth()).rejects.toMatchObject({ code: "unauthenticated" });
        });

        it("superAdmin 이 아니면 거부한다", async () => {
            await expect(call(undefined, { uid: "u", token: { role: "admin" } })).rejects.toMatchObject({ code: "permission-denied" });
        });

        it("답변이 비었거나 문자열이 아니면 거부한다", async () => {
            await expect(call({ feedbackId: "fb-1", replyText: "  " })).rejects.toMatchObject({ code: "invalid-argument" });
            await expect(call({ feedbackId: "fb-1", replyText: 3 })).rejects.toMatchObject({ code: "invalid-argument" });
            expect(mockUpdate).not.toHaveBeenCalled();
        });

        it("이미 답변한 의견은 다시 보내지 않는다", async () => {
            givenFeedback({ ...MEMBER_FEEDBACK, status: "resolved" });
            await expect(call()).rejects.toMatchObject({ code: "already-exists" });
            expect(mockUpdate).not.toHaveBeenCalled();
        });
    });

    describe("로그인 사용자 건의", () => {
        it("답변을 저장하고, 푸시는 평문 미리보기·알림함은 원문으로 보낸다", async () => {
            givenFeedback(MEMBER_FEEDBACK);
            await expect(call()).resolves.toEqual({ success: true });

            expect(mockUpdate).toHaveBeenCalledWith(expect.objectContaining({ reply: REPLY, status: "resolved", repliedBy: "superAdmin" }));
            const push = mockPush.mock.calls[0];
            expect(push[0]).toBe("user-1");
            expect(push[1].body).toBe("반영했습니다\n• 첫째 안내\n• <script>x</script>");
            expect(push[1].body).not.toContain("**");
            expect(mockInApp).toHaveBeenCalledWith("user-1", "feedback_reply", "의견에 답변이 도착했습니다", REPLY, "org-1");
            expect(mockSendMail).not.toHaveBeenCalled();
        });

        it("푸시 미리보기는 평문 기준 80자에서 자른다", async () => {
            givenFeedback(MEMBER_FEEDBACK);
            await call({ feedbackId: "fb-1", replyText: `**${"가".repeat(100)}**` });
            expect(mockPush.mock.calls[0][1].body).toBe(`${"가".repeat(80)}...`);
        });
    });

    describe("비로그인 공개 문의", () => {
        it("가짜 UID 로 푸시·알림을 만들지 않고 남긴 이메일로 답변 메일을 보낸다", async () => {
            givenFeedback(PUBLIC_INQUIRY);
            await expect(call()).resolves.toEqual({ success: true, emailSent: true });

            expect(mockUpdate).toHaveBeenCalled();
            expect(mockPush).not.toHaveBeenCalled();
            expect(mockInApp).not.toHaveBeenCalled();
            const mail = mockSendMail.mock.calls[0][0];
            expect(mail.to).toBe("visitor@example.org");
            expect(mail.subject).toBe("[방과후 교실] 문의하신 내용에 답변드립니다");
        });

        it("답변 메일은 서식을 HTML 로 그리고 글자는 이스케이프한다", async () => {
            givenFeedback(PUBLIC_INQUIRY);
            await call();
            const html = mockSendMail.mock.calls[0][0].html as string;
            expect(html).toContain("<strong>반영했습니다</strong>");
            expect(html).toContain("<ul");
            expect(html).toContain('href="https://a.kr/guide"');
            expect(html).toContain("&lt;script&gt;x&lt;/script&gt;");
            expect(html).not.toContain("<script>");
            // 문의자 이름(신뢰할 수 없는 값)도 이스케이프
            expect(html).toContain("&lt;b&gt;홍길동&lt;/b&gt;");
        });

        it("문의 본문은 메일에 싣지 않는다 — 남의 주소로 링크를 보내는 피싱 경로", async () => {
            givenFeedback(PUBLIC_INQUIRY);
            await call();
            const html = mockSendMail.mock.calls[0][0].html as string;
            expect(html).not.toContain("evil.example");
            expect(html).not.toContain("여기서 로그인");
        });

        it("메일 설정이 없으면 답변은 저장하고 emailSent:false", async () => {
            delete process.env.GMAIL_APP_PASSWORD;
            givenFeedback(PUBLIC_INQUIRY);
            await expect(call()).resolves.toEqual({ success: true, emailSent: false });
            expect(mockUpdate).toHaveBeenCalled();
            expect(mockSendMail).not.toHaveBeenCalled();
        });

        it("메일 발송이 실패해도 던지지 않고 emailSent:false", async () => {
            mockSendMail.mockRejectedValue(new Error("SMTP down"));
            givenFeedback(PUBLIC_INQUIRY);
            await expect(call()).resolves.toEqual({ success: true, emailSent: false });
        });

        it("이메일이 없는 공개 문의는 emailSent:false", async () => {
            givenFeedback({ ...PUBLIC_INQUIRY, userEmail: "" });
            await expect(call()).resolves.toEqual({ success: true, emailSent: false });
            expect(mockSendMail).not.toHaveBeenCalled();
        });

        it("로그에 받는 사람 이메일 원문을 남기지 않는다", async () => {
            givenFeedback(PUBLIC_INQUIRY);
            await call();
            const logged = (console.log as jest.Mock).mock.calls.flat().join(" ");
            expect(logged).not.toContain("visitor@example.org");
        });
    });
});
