/**
 * notifyNewApplication — 기관 신청 상태 변화 알림 트리거 단위 테스트.
 *
 * nodemailer·Discord·알림톡을 목킹하고 v2 트리거의 `.run(event)` 로 직접 호출한다.
 *
 * 고정하는 보장:
 *  - 상태 전이별 알림: 신규 신청(Discord + 운영자 메일) / 반려(Discord + 신청자 알림톡) / 승인 / 자진 탈퇴
 *  - 상태가 바뀌지 않은 수정·삭제에는 아무것도 보내지 않는다
 *  - Discord(국외, 무기한 보존)에는 이름·연락처·이메일을 마스킹해 보낸다
 *  - 운영자 메일 본문의 신청자 입력값은 HTML 이스케이프 — 공식 발신 메일을 통한 피싱 차단
 *  - 수신자 환경변수가 없으면 운영자 메일을 보내지 않는다 (개인 메일로 PII 유출 방지)
 *  - 반려 사유가 없으면 신청자 알림톡을 보내지 않는다 (운영자용 폴백 문구 노출 방지)
 *  - 반려·승인·탈퇴 알림은 기존 문서의 상태 전이에서만 — 생성 시점부터 결정 상태면 보내지 않는다
 */
const mockSendMail = jest.fn();
jest.mock("nodemailer", () => ({ createTransport: () => ({ sendMail: (...a: unknown[]) => mockSendMail(...a) }) }));
const mockDiscord = jest.fn();
jest.mock("../utils/discord", () => ({
    sendDiscordAlert: (...a: unknown[]) => mockDiscord(...a),
    escapeDiscordMarkdown: jest.requireActual("../utils/discord").escapeDiscordMarkdown,
}));
const mockRejectionAlimtalk = jest.fn();
jest.mock("../utils/sendAlimtalk", () => ({ sendRejectionAlimtalk: (...a: unknown[]) => mockRejectionAlimtalk(...a) }));
jest.mock("../utils/secretParams", () => ({ GMAIL_APP_PASSWORD: { value: () => "" }, ALIMTALK_PROXY_TOKEN: { value: () => "" } }));
jest.mock("../utils/serviceUrls", () => ({ getServiceUrl: () => "https://app.example.kr" }));

import { notifyNewApplication } from "../utils/notifyNewApplication";

type Doc = Record<string, unknown>;
const application = (patch: Doc = {}): Doc => ({
    name: "행복복지관",
    applicantName: "김신청",
    applicantEmail: "kim@example.org",
    applicantPhone: "010-1234-5678",
    status: "pending",
    createdAt: { seconds: 1790000000 },
    ...patch,
});

async function fire(before: Doc | undefined, after: Doc | undefined) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await (notifyNewApplication as any).run({
        data: { before: { data: () => before }, after: { data: () => after } },
        params: { orgId: "org-a" },
    });
}
/** Discord 에 보이는 글자 기준 — escapeDiscordMarkdown 의 역슬래시를 걷어 내고 비교한다 */
const discordPayload = () =>
    JSON.stringify(mockDiscord.mock.calls[0][0], (_k: string, v: unknown) => (typeof v === "string" ? v.replace(/\\([\\`*_~|>[\]#])/g, "$1") : v));
const rawDiscordPayload = () => JSON.stringify(mockDiscord.mock.calls[0][0]);

describe("notifyNewApplication", () => {
    const env = { ...process.env };
    afterAll(() => { process.env = env; });
    beforeEach(() => {
        jest.clearAllMocks();
        process.env.GMAIL_USER = "noreply@example.kr";
        process.env.GMAIL_APP_PASSWORD = "app-pass";
        process.env.NEW_ORG_ALERT_EMAIL = "ops@example.kr";
        mockDiscord.mockResolvedValue(undefined);
        mockSendMail.mockResolvedValue({});
        mockRejectionAlimtalk.mockResolvedValue({ success: true });
        jest.spyOn(console, "log").mockImplementation(() => undefined);
        jest.spyOn(console, "warn").mockImplementation(() => undefined);
        jest.spyOn(console, "error").mockImplementation(() => undefined);
    });

    describe("신규 신청", () => {
        it("Discord 와 운영자 메일로 알린다", async () => {
            await fire(undefined, application());

            expect(mockDiscord).toHaveBeenCalledTimes(1);
            expect(mockDiscord.mock.calls[0][0].title).toContain("새 기관 신청");
            expect(mockSendMail).toHaveBeenCalledTimes(1);
            const mail = mockSendMail.mock.calls[0][0];
            expect(mail.to).toBe("ops@example.kr");
            expect(mail.subject).toBe("[방과후 교실] 새 기관 신청: 행복복지관");
            // 운영자 메일에는 승인 처리에 필요한 전체 정보가 들어간다
            expect(mail.html).toContain("kim@example.org");
            expect(mail.html).toContain("010-1234-5678");
        });

        it("다른 상태에서 pending 으로 돌아와도 신규 신청으로 알린다", async () => {
            await fire(application({ status: "rejected" }), application());
            expect(mockSendMail).toHaveBeenCalledTimes(1);
        });

        it("Discord 에는 이름·연락처·이메일을 마스킹해 보낸다", async () => {
            await fire(undefined, application());

            const payload = discordPayload();
            expect(payload).not.toContain("김신청");
            expect(payload).not.toContain("kim@example.org");
            expect(payload).not.toContain("1234-5678");
            expect(payload).toContain("김*청");
            expect(payload).toContain("010****78");
            expect(payload).toContain("ki***@example.org");
        });

        it("Discord 에 보낼 때 기관명의 마크다운 링크 문법을 무력화한다 (2026-12 보안 점검)", async () => {
            await fire(undefined, application({ name: "[신청 승인하기](https://evil.example/x)" }));

            const raw = rawDiscordPayload();
            expect(raw).not.toContain("[신청 승인하기](");
            expect(raw).toContain("\\\\[신청 승인하기\\\\]");
        });

        it("운영자 메일 본문의 신청자 입력값은 HTML 이스케이프한다 (피싱 링크 주입 차단)", async () => {
            await fire(undefined, application({
                name: `복지관<a href="https://evil.example">긴급 승인</a>`,
                applicantName: `<img src=x onerror=alert(1)>`,
                applicantEmail: `x@y.kr"><script>`,
                applicantPhone: `<b>010</b>`,
            }));

            const html = mockSendMail.mock.calls[0][0].html as string;
            expect(html).not.toContain('<a href="https://evil.example">');
            expect(html).not.toContain("<img src=x");
            expect(html).not.toContain("<script>");
            expect(html).not.toContain("<b>010</b>");
            expect(html).toContain("복지관&lt;a href=&quot;https://evil.example&quot;&gt;긴급 승인&lt;/a&gt;");
        });

        it("수신자 환경변수가 없으면 운영자 메일을 보내지 않는다 (Discord 는 보냄)", async () => {
            delete process.env.NEW_ORG_ALERT_EMAIL;
            await fire(undefined, application());
            expect(mockDiscord).toHaveBeenCalledTimes(1);
            expect(mockSendMail).not.toHaveBeenCalled();
        });

        it("Gmail 설정이 없으면 메일을 보내지 않는다", async () => {
            delete process.env.GMAIL_APP_PASSWORD;
            await fire(undefined, application());
            expect(mockSendMail).not.toHaveBeenCalled();
        });

        it("메일 발송이 실패해도 트리거는 실패하지 않는다", async () => {
            mockSendMail.mockRejectedValue(new Error("SMTP 535"));
            await expect(fire(undefined, application())).resolves.toBeUndefined();
        });

        it("로그에 기관명·운영자 주소를 남기지 않는다", async () => {
            const logSpy = jest.spyOn(console, "log");
            await fire(undefined, application());
            for (const args of logSpy.mock.calls) {
                expect(args.join(" ")).not.toContain("ops@example.kr");
                expect(args.join(" ")).not.toContain("행복복지관");
            }
        });
    });

    describe("반려", () => {
        it("수동 반려 사유로 Discord 와 신청자 알림톡을 보낸다", async () => {
            await fire(application(), application({ status: "rejected", rejectionReason: "증빙서류 불명확" }));

            expect(mockDiscord.mock.calls[0][0].description).toContain("증빙서류 불명확");
            expect(mockRejectionAlimtalk).toHaveBeenCalledWith(
                "010-1234-5678", "김신청", "행복복지관", expect.any(String), "증빙서류 불명확",
            );
            expect(mockSendMail).not.toHaveBeenCalled();
        });

        it("수동 사유가 없으면 aiVerifyDetail.reason 은 Discord 에만 쓰고 신청자 알림톡은 보내지 않는다", async () => {
            // aiVerifyDetail.reason 은 서버가 쓰지 않는 레거시 필드 — 출처 불명 문구를 공식 알림톡으로 내보내지 않는다
            await fire(application(), application({ status: "rejected", aiVerifyDetail: { reason: "영리 사업자" } }));
            expect(mockDiscord.mock.calls[0][0].description).toContain("영리 사업자");
            expect(mockRejectionAlimtalk).not.toHaveBeenCalled();
        });

        it("반려 사유가 전혀 없으면 신청자 알림톡을 보내지 않는다 (운영자용 폴백 문구 노출 방지)", async () => {
            await fire(application(), application({ status: "rejected" }));
            expect(mockDiscord).toHaveBeenCalledTimes(1);
            expect(mockRejectionAlimtalk).not.toHaveBeenCalled();
        });

        it("신청자 전화번호가 없으면 알림톡을 건너뛴다", async () => {
            await fire(application(), application({ status: "rejected", rejectionReason: "사유", applicantPhone: "" }));
            expect(mockRejectionAlimtalk).not.toHaveBeenCalled();
        });

        it("Discord 에 신청자 이름을 마스킹해 보낸다", async () => {
            await fire(application(), application({ status: "rejected", rejectionReason: "사유" }));
            expect(discordPayload()).not.toContain("김신청");
        });
    });

    describe("승인·탈퇴", () => {
        it("승인되면 Discord 로만 알린다", async () => {
            await fire(application(), application({ status: "approved" }));
            expect(mockDiscord.mock.calls[0][0].title).toContain("승인 완료");
            expect(mockSendMail).not.toHaveBeenCalled();
            expect(mockRejectionAlimtalk).not.toHaveBeenCalled();
        });

        it("자진 탈퇴는 사유 코드를 한글 라벨로 바꿔 알린다", async () => {
            await fire(
                application({ status: "approved" }),
                application({ status: "withdrawn", withdrawalReason: "org_closed", withdrawalReasonDetail: "사업 종료" }),
            );
            const desc = mockDiscord.mock.calls[0][0].description as string;
            expect(desc).toContain("기관 폐업/사업 종료");
            expect(desc).toContain("사업 종료");
        });
    });

    describe("알리지 않는 경우", () => {
        it("상태가 그대로인 수정에는 아무것도 보내지 않는다", async () => {
            await fire(application({ status: "approved" }), application({ status: "approved", name: "새이름" }));
            expect(mockDiscord).not.toHaveBeenCalled();
            expect(mockSendMail).not.toHaveBeenCalled();
        });

        it("문서 삭제에는 아무것도 보내지 않는다", async () => {
            await fire(application(), undefined);
            expect(mockDiscord).not.toHaveBeenCalled();
        });
    });

    describe("생성 시점부터 결정 상태인 문서 — 위조 경로 (상태 전이가 아님)", () => {
        // 정상 신청은 항상 pending 으로 생성된다. 처음부터 rejected/approved/withdrawn 인 문서는
        // 클라이언트 직접 생성(규칙으로 차단됨) 같은 비정상 경로뿐이므로 아무것도 보내지 않는다.
        it("rejected 로 생성된 문서는 임의 번호로 반려 알림톡을 보내지 않는다", async () => {
            await fire(undefined, application({
                status: "rejected",
                applicantPhone: "010-9999-9999",
                rejectionReason: "공격자가 쓴 문구 http://evil.example",
            }));
            expect(mockRejectionAlimtalk).not.toHaveBeenCalled();
            expect(mockDiscord).not.toHaveBeenCalled();
        });

        it.each(["approved", "withdrawn"])("%s 로 생성된 문서는 알리지 않는다", async (status) => {
            await fire(undefined, application({ status }));
            expect(mockDiscord).not.toHaveBeenCalled();
            expect(mockSendMail).not.toHaveBeenCalled();
        });
    });
});
