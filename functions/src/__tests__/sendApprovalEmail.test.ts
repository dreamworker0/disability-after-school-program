/**
 * sendApprovalEmail — 기관 승인 이메일(헬퍼 + 슈퍼관리자 callable) 단위 테스트.
 *
 * nodemailer 를 목킹해 실제 발송 없이 CI 에서 실행된다.
 *
 * 고정하는 보장:
 *  - callable 은 superAdmin 만, 레이트리밋 후 필수값 검증
 *  - 기관명·신청자명(신청 폼에서 온 신뢰할 수 없는 값)은 HTML 이스케이프 — 메일 본문 주입 차단
 *  - 초대코드는 링크 주소에 URL 인코딩
 *  - Gmail 설정이 없거나 발송이 실패하면 success:false (callable 은 internal)
 *  - 로그에 수신자 이메일 원문을 남기지 않는다
 */
const mockSendMail = jest.fn();
jest.mock("nodemailer", () => ({ createTransport: () => ({ sendMail: (...a: unknown[]) => mockSendMail(...a) }) }));
const mockRateLimit = jest.fn();
jest.mock("../utils/rateLimit", () => ({ checkRateLimitByUid: (...a: unknown[]) => mockRateLimit(...a) }));
jest.mock("../utils/secretParams", () => ({ GMAIL_APP_PASSWORD: { value: () => "" } }));
jest.mock("../utils/serviceUrls", () => ({ getServiceUrl: () => "https://app.example.kr" }));

import fft from "firebase-functions-test";
import { sendApprovalEmail, sendApprovalEmailHelper } from "../utils/sendApprovalEmail";

const testEnv = fft({ projectId: "demo-vehicle-log" });
const wrapped = testEnv.wrap(sendApprovalEmail);

const superAdmin = { uid: "super-1", token: { role: "superAdmin" } };
const data = { recipientEmail: "kim@example.org", orgName: "행복복지관", inviteCode: "AB12CD", applicantName: "김신청" };
const call = (d: Record<string, unknown> = data, auth: unknown = superAdmin) =>
    wrapped((auth === undefined ? { data: d } : { data: d, auth }) as never);
const sentHtml = () => mockSendMail.mock.calls[0][0].html as string;

describe("sendApprovalEmail", () => {
    const env = { ...process.env };
    afterAll(() => { process.env = env; testEnv.cleanup(); });
    beforeEach(() => {
        jest.clearAllMocks();
        process.env.GMAIL_USER = "noreply@example.kr";
        process.env.GMAIL_APP_PASSWORD = "app-pass";
        mockSendMail.mockResolvedValue({});
        mockRateLimit.mockResolvedValue(undefined);
        jest.spyOn(console, "log").mockImplementation(() => undefined);
        jest.spyOn(console, "error").mockImplementation(() => undefined);
    });

    describe("헬퍼 — 메일 본문", () => {
        it("신청자에게 기관명·초대코드·서비스 링크를 담아 보낸다", async () => {
            const result = await sendApprovalEmailHelper("kim@example.org", "행복복지관", "AB12CD", "김신청");

            expect(result).toEqual({ success: true });
            const mail = mockSendMail.mock.calls[0][0];
            expect(mail.to).toBe("kim@example.org");
            expect(mail.subject).toBe("[방과후 교실] 행복복지관 기관 승인 완료");
            expect(mail.html).toContain("<strong>김신청</strong>님");
            expect(mail.html).toContain("AB12CD");
            expect(mail.html).toContain('href="https://app.example.kr?code=AB12CD"');
        });

        it("기관명·신청자명에 들어간 HTML 은 이스케이프한다 (피싱 링크 주입 차단)", async () => {
            await sendApprovalEmailHelper(
                "kim@example.org",
                `복지관<a href="https://evil.example">로그인</a>`,
                "AB12CD",
                `<img src=x onerror=alert(1)>`,
            );

            const html = sentHtml();
            expect(html).not.toContain('<a href="https://evil.example">');
            expect(html).not.toContain("<img src=x");
            expect(html).toContain("복지관&lt;a href=&quot;https://evil.example&quot;&gt;로그인&lt;/a&gt;");
        });

        it("초대코드는 링크 주소에서 URL 인코딩한다", async () => {
            await sendApprovalEmailHelper("kim@example.org", "기관", `A"&B`, "김");
            expect(sentHtml()).toContain('href="https://app.example.kr?code=A%22%26B"');
        });

        it("신청자명이 없으면 기관명으로 인사한다", async () => {
            await sendApprovalEmailHelper("kim@example.org", "행복복지관", "AB12CD");
            expect(sentHtml()).toContain("<strong>행복복지관</strong>님");
        });

        it("Gmail 설정이 없으면 보내지 않고 실패를 돌려준다", async () => {
            delete process.env.GMAIL_USER;
            const result = await sendApprovalEmailHelper("kim@example.org", "기관", "AB12CD");
            expect(result).toEqual({ success: false, message: "GMAIL 설정 미비" });
            expect(mockSendMail).not.toHaveBeenCalled();
        });

        it("발송이 실패하면 success:false 와 사유를 돌려준다", async () => {
            mockSendMail.mockRejectedValue(new Error("SMTP 535"));
            await expect(sendApprovalEmailHelper("kim@example.org", "기관", "AB12CD"))
                .resolves.toEqual({ success: false, message: "SMTP 535" });
        });

        it("로그에 수신자 이메일 원문을 남기지 않는다", async () => {
            const logSpy = jest.spyOn(console, "log");
            await sendApprovalEmailHelper("kim@example.org", "기관", "AB12CD");
            for (const args of logSpy.mock.calls) expect(args.join(" ")).not.toContain("kim@example.org");
        });
    });

    describe("callable", () => {
        it("로그인하지 않으면 거부한다", async () => {
            await expect(wrapped({ data } as never)).rejects.toMatchObject({ code: "unauthenticated" });
        });

        it("superAdmin 이 아니면 거부하고 레이트리밋·발송까지 가지 않는다", async () => {
            await expect(call(data, { uid: "admin-1", token: { role: "admin" } })).rejects.toMatchObject({ code: "permission-denied" });
            expect(mockRateLimit).not.toHaveBeenCalled();
            expect(mockSendMail).not.toHaveBeenCalled();
        });

        it("호출자 uid 로 레이트리밋을 검사한다", async () => {
            await call();
            expect(mockRateLimit).toHaveBeenCalledWith("sendApprovalEmail", "super-1", expect.any(Number), expect.any(Number));
        });

        it.each(["recipientEmail", "orgName", "inviteCode"])("%s 가 없으면 거부한다", async (field) => {
            await expect(call({ ...data, [field]: "" })).rejects.toMatchObject({ code: "invalid-argument" });
            expect(mockSendMail).not.toHaveBeenCalled();
        });

        it("발송에 성공하면 success:true", async () => {
            await expect(call()).resolves.toEqual({ success: true });
        });

        it("발송이 실패하면 internal", async () => {
            mockSendMail.mockRejectedValue(new Error("SMTP 535"));
            await expect(call()).rejects.toMatchObject({ code: "internal" });
        });
    });
});
