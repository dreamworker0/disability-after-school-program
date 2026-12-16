/**
 * submitOrgApplication — 기관 가입 신청(로그인 전 공개 엔드포인트) 단위 테스트.
 *
 * Firestore·Storage·OCR·레이트리밋을 목킹해 에뮬레이터 없이 CI(`npm test`)에서 실행된다.
 * 약관 동의 검증(legalConsent)은 실제 모듈을 쓴다.
 *
 * 고정하는 보장:
 *  - 필수값·증빙·약관 동의(현재 버전)를 서버가 최종 판정한다
 *  - 입력 길이 상한·MIME 허용 목록 (비로그인 공개 엔드포인트)
 *  - 레이트리밋: 판별 단계는 이메일→IP→전역 3겹(failClosed), 접수 한도는 판별을 통과한 신청에만
 *    (이메일은 공격자가 정하는 값이라 이메일 키만으로는 운영자 알림 스팸·Gemini 비용을 못 막는다)
 *  - 명백한 비영리 미증빙은 Storage 업로드·문서 생성 **전에** 차단한다 (개인정보 미보관)
 *  - OCR 장애는 접수를 막지 않는다 — 판별 결과 없이 pending 으로 접수
 *  - 접수 문서는 pending·동의 버전·판별 결과(자동 승인 트리거 재사용용)를 담는다
 *  - 요건 미충족 오류는 그대로, 시스템 오류는 internal 로 전달
 *  - 로그에 이메일 평문을 남기지 않는다
 */
import { HttpsError } from "firebase-functions/v2/https";

// ── 목킹: Firestore / Storage ───────────────────────────────────────────
const mockSet = jest.fn();
jest.mock("firebase-admin/firestore", () => ({
    getFirestore: () => ({
        collection: () => ({ doc: () => ({ id: "org-auto-id", set: mockSet }) }),
    }),
    FieldValue: { serverTimestamp: () => "SERVER_TS" },
}));
const mockSave = jest.fn();
const mockFile = jest.fn(() => ({ save: mockSave }));
jest.mock("firebase-admin/storage", () => ({
    getStorage: () => ({ bucket: () => ({ name: "demo.appspot.com", file: mockFile }) }),
}));
jest.mock("uuid", () => ({ v4: () => "token-uuid" }));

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
const mockAnalyze = jest.fn();
jest.mock("../utils/orgDocumentOcr", () => ({ analyzeOrgDocument: (...a: unknown[]) => mockAnalyze(...a) }));
const mockScreen = jest.fn();
const mockShouldBlock = jest.fn();
jest.mock("../utils/orgDocumentScreening", () => ({
    screenOrgDocument: (...a: unknown[]) => mockScreen(...a),
    shouldBlockApplication: (...a: unknown[]) => mockShouldBlock(...a),
}));
jest.mock("../utils/secretParams", () => ({
    ANTHROPIC_API_KEY: { value: () => "anthropic-key" },
    GEMINI_API_KEY: { value: () => "gemini-key" },
    aiKeys: () => ({ anthropic: "anthropic-key", gemini: "gemini-key" }),
}));
const mockLog = jest.fn();
// wrapHandler 는 실제 동작(클라이언트 오류 그대로 전달)을 유지하고, log 만 관찰한다
jest.mock("../utils/helpers", () => {
    const actual = jest.requireActual("../utils/helpers");
    return { ...actual, log: (...a: unknown[]) => mockLog(...a) };
});

import fft from "firebase-functions-test";
import { submitOrgApplication } from "../api/submitOrgApplication";
import { TERMS_VERSION, PRIVACY_VERSION } from "../utils/legalVersions";

const testEnv = fft({ projectId: "demo-vehicle-log" });
const wrapped = testEnv.wrap(submitOrgApplication);

const EMAIL = "Applicant@Example.org";
const IMAGE_B64 = Buffer.from("fake-image-bytes").toString("base64");

const payload = (patch: Record<string, unknown> = {}) => ({
    orgName: "  행복장애인복지관  ",
    applicantName: " 홍길동 ",
    applicantEmail: `  ${EMAIL} `,
    applicantPhone: "010-1234-5678",
    message: " 잘 부탁드립니다 ",
    imageBase64: IMAGE_B64,
    imageMimeType: "image/jpeg",
    agreements: { terms: true, privacy: true, termsVersion: TERMS_VERSION, privacyVersion: PRIVACY_VERSION },
    ...patch,
});
const RAW_REQUEST = { headers: { "x-forwarded-for": "203.0.113.9, 10.0.0.1" } };
const call = (data: Record<string, unknown> = payload()) => wrapped({ data, rawRequest: RAW_REQUEST } as never);
const FAIL_CLOSED = { failClosed: true };

const ocr = {
    documentType: "고유번호증", uniqueNumber: "123-82-00000", extractedName: "행복장애인복지관",
    nameMatch: true, address: "서울시", aiVerified: true, documentCategory: "고유번호증", entityType: "비영리", raw: "",
};
const PASS = { verdict: "pass", code: "NONPROFIT_CONFIRMED", message: "" };
const REJECT = { verdict: "reject", code: "FOR_PROFIT_DOCUMENT", message: "영리 사업자 서류로는 신청할 수 없습니다." };

describe("submitOrgApplication", () => {
    afterAll(() => testEnv.cleanup());
    beforeEach(() => {
        jest.clearAllMocks();
        mockRateLimit.mockResolvedValue(undefined);
        mockGlobalRateLimit.mockResolvedValue(undefined);
        mockAnalyze.mockResolvedValue(ocr);
        mockScreen.mockReturnValue(PASS);
        mockShouldBlock.mockReturnValue(false);
        mockSave.mockResolvedValue(undefined);
        mockSet.mockResolvedValue(undefined);
    });

    describe("입력·동의 검증 — 서버가 최종 판정", () => {
        it.each(["orgName", "applicantName", "applicantEmail", "applicantPhone"])("%s 가 없으면 거부", async (field) => {
            await expect(call(payload({ [field]: "" }))).rejects.toMatchObject({ code: "invalid-argument" });
            expect(mockRateLimit).not.toHaveBeenCalled();
        });

        it.each(["02-123-4567", "031-1234-5678", "1588-1234", "010-123-456", "abc"])(
            "휴대폰 번호가 아니면(%s) 레이트리밋·OCR 전에 거부한다 (승인 알림톡을 받을 수 없음)",
            async (phone) => {
                await expect(call(payload({ applicantPhone: phone }))).rejects.toMatchObject({
                    code: "invalid-argument", message: expect.stringContaining("휴대폰 번호"),
                });
                expect(mockRateLimit).not.toHaveBeenCalled();
                expect(mockAnalyze).not.toHaveBeenCalled();
            },
        );

        it.each(["01012345678", "010-1234-5678", "011-123-4567", " 019 1234 5678 "])(
            "휴대폰 번호(%s)는 형식과 상관없이 통과한다",
            async (phone) => {
                await expect(call(payload({ applicantPhone: phone }))).resolves.toBeDefined();
            },
        );

        it.each([
            ["orgName", "행복복지관 https://evil.example"],
            ["orgName", "확인 www.evil.kr"],
            ["applicantName", "홍길동 bit.ly/abc"],
            ["applicantName", "evil.com 담당자"],
        ])("%s 에 인터넷 주소(%s)가 있으면 레이트리밋·OCR 전에 거부한다 (공식 알림톡 낚시 방지)", async (field, value) => {
            await expect(call(payload({ [field]: value }))).rejects.toMatchObject({
                code: "invalid-argument", message: expect.stringContaining("인터넷 주소"),
            });
            expect(mockRateLimit).not.toHaveBeenCalled();
            expect(mockAnalyze).not.toHaveBeenCalled();
        });

        it.each(["(사)한국장애인부모회 서울지부", "사회복지법인 행복재단 행복복지관", "A.C.E 발달센터"])(
            "평범한 기관명(%s)은 통과한다",
            async (orgName) => {
                await expect(call(payload({ orgName }))).resolves.toBeDefined();
            },
        );

        it.each(["imageBase64", "imageMimeType"])("증빙 %s 가 없으면 거부", async (field) => {
            await expect(call(payload({ [field]: "" }))).rejects.toMatchObject({
                code: "invalid-argument", message: expect.stringContaining("증빙서류"),
            });
        });

        it("약관 동의가 없으면 failed-precondition (클라이언트 버튼 우회 방어)", async () => {
            await expect(call(payload({ agreements: { terms: true, privacy: false } })))
                .rejects.toMatchObject({ code: "failed-precondition", message: expect.stringContaining("모두 동의") });
            expect(mockAnalyze).not.toHaveBeenCalled();
        });

        it("구버전 약관에 동의했으면 새로고침 후 재동의를 안내한다", async () => {
            await expect(call(payload({
                agreements: { terms: true, privacy: true, termsVersion: "2000-01-01", privacyVersion: PRIVACY_VERSION },
            }))).rejects.toMatchObject({ code: "failed-precondition", message: expect.stringContaining("개정") });
        });

        it("5MB 를 넘는 파일은 판별 전에 거부한다", async () => {
            const big = Buffer.alloc(5 * 1024 * 1024 + 1).toString("base64");
            await expect(call(payload({ imageBase64: big }))).rejects.toMatchObject({ code: "out-of-range" });
            expect(mockAnalyze).not.toHaveBeenCalled();
            expect(mockSave).not.toHaveBeenCalled();
        });

        it.each([
            ["orgName", "가".repeat(201)],
            ["applicantName", "가".repeat(101)],
            ["applicantEmail", `${"a".repeat(320)}@x.kr`],
            ["applicantPhone", "0".repeat(41)],
            ["message", "가".repeat(2001)],
        ])("%s 가 상한을 넘으면 레이트리밋·OCR 전에 거부한다", async (field, value) => {
            await expect(call(payload({ [field]: value }))).rejects.toMatchObject({ code: "invalid-argument" });
            expect(mockRateLimit).not.toHaveBeenCalled();
            expect(mockAnalyze).not.toHaveBeenCalled();
        });

        it.each(["text/html", "image/svg+xml", "application/octet-stream"])(
            "허용 목록 밖의 MIME(%s)은 거부한다 (증빙 경로에 렌더 가능한 파일 업로드 차단)",
            async (mime) => {
                await expect(call(payload({ imageMimeType: mime }))).rejects.toMatchObject({ code: "invalid-argument" });
                expect(mockSave).not.toHaveBeenCalled();
            },
        );

        it("base64 문자열이 상한을 넘으면 디코딩 전에 거부한다", async () => {
            await expect(call(payload({ imageBase64: "A".repeat(7 * 1024 * 1024 + 1) })))
                .rejects.toMatchObject({ code: "invalid-argument" });
            expect(mockRateLimit).not.toHaveBeenCalled();
        });
    });

    describe("레이트리밋 — 이메일·IP·전역 3겹 + 접수 한도", () => {
        it("판별 단계는 이메일 → IP → 전역 순(좁은 키 → 넓은 키)으로, 모두 failClosed 로 검사한다", async () => {
            await call();
            expect(mockRateLimit).toHaveBeenNthCalledWith(1, "submitOrgApplicationScreen", "applicant@example.org", 10, 3600, FAIL_CLOSED);
            expect(mockRateLimit).toHaveBeenNthCalledWith(2, "submitOrgApplicationIp", "203.0.113.9", 10, 3600, FAIL_CLOSED);
            expect(mockGlobalRateLimit).toHaveBeenCalledWith("submitOrgApplication", 200, 86400, FAIL_CLOSED);
            expect(mockRateLimit).toHaveBeenNthCalledWith(3, "submitOrgApplication", "applicant@example.org", 3, 3600, FAIL_CLOSED);
        });

        it("이메일을 바꿔도 같은 IP 면 IP 한도에 걸린다 — 알림·OCR 을 쓰지 않는다", async () => {
            mockRateLimit.mockImplementation(async (name: string) => {
                if (name === "submitOrgApplicationIp") throw new HttpsError("resource-exhausted", "요청이 너무 많습니다.");
            });
            await expect(call(payload({ applicantEmail: "other-1@example.org" }))).rejects.toMatchObject({ code: "resource-exhausted" });
            expect(mockGlobalRateLimit).not.toHaveBeenCalled(); // 좁은 키에서 거부된 요청은 전역을 소비하지 않는다
            expect(mockAnalyze).not.toHaveBeenCalled();
            expect(mockSet).not.toHaveBeenCalled();
        });

        it("전역 상한을 넘으면 OCR·업로드·문서 생성(→운영자 알림)을 하지 않는다", async () => {
            mockGlobalRateLimit.mockRejectedValue(new HttpsError("resource-exhausted", "요청이 몰려"));
            await expect(call()).rejects.toMatchObject({ code: "resource-exhausted" });
            expect(mockAnalyze).not.toHaveBeenCalled();
            expect(mockSave).not.toHaveBeenCalled();
            expect(mockSet).not.toHaveBeenCalled();
        });

        it("레이트리밋 저장소 장애(unavailable)도 그대로 거부된다 (failClosed)", async () => {
            mockRateLimit.mockRejectedValueOnce(new HttpsError("unavailable", "일시적인 오류"));
            await expect(call()).rejects.toMatchObject({ code: "unavailable" });
            expect(mockAnalyze).not.toHaveBeenCalled();
        });

        it("판별 한도를 넘으면 Gemini 를 호출하지 않는다", async () => {
            mockRateLimit.mockRejectedValueOnce(new HttpsError("resource-exhausted", "요청이 너무 많습니다."));
            await expect(call()).rejects.toMatchObject({ code: "resource-exhausted" });
            expect(mockAnalyze).not.toHaveBeenCalled();
        });

        it("서류가 반려된 시도는 접수 한도를 소모하지 않는다", async () => {
            mockScreen.mockReturnValue(REJECT);
            mockShouldBlock.mockReturnValue(true);
            await call().catch(() => undefined);
            expect(mockRateLimit).toHaveBeenCalledTimes(2); // 이메일·IP (판별 단계)
            expect(mockRateLimit).not.toHaveBeenCalledWith("submitOrgApplication", expect.anything(), 3, 3600, FAIL_CLOSED);
        });

        it("접수 한도를 넘으면 업로드·문서 생성을 하지 않는다", async () => {
            mockRateLimit
                .mockResolvedValueOnce(undefined)
                .mockResolvedValueOnce(undefined)
                .mockRejectedValueOnce(new HttpsError("resource-exhausted", "요청이 너무 많습니다."));
            await expect(call()).rejects.toMatchObject({ code: "resource-exhausted" });
            expect(mockSave).not.toHaveBeenCalled();
            expect(mockSet).not.toHaveBeenCalled();
        });
    });

    describe("증빙서류 사전 판별", () => {
        it("명백한 미증빙은 업로드·문서 생성 전에 차단하고 사유 코드를 전달한다", async () => {
            mockScreen.mockReturnValue(REJECT);
            mockShouldBlock.mockReturnValue(true);

            const err = await call().catch((e: HttpsError) => e);

            expect(err).toMatchObject({
                code: "failed-precondition",
                message: REJECT.message,
                details: { code: "FOR_PROFIT_DOCUMENT", documentType: "고유번호증", extractedName: "행복장애인복지관" },
            });
            expect(mockSave).not.toHaveBeenCalled();
            expect(mockSet).not.toHaveBeenCalled();
        });

        it("data: URI 접두어를 떼고 trim 한 기관명으로 판별한다", async () => {
            await call(payload({ imageBase64: `data:image/jpeg;base64,${IMAGE_B64}` }));
            expect(mockAnalyze).toHaveBeenCalledWith(IMAGE_B64, "image/jpeg", "행복장애인복지관", { anthropic: "anthropic-key", gemini: "gemini-key" });
            expect(mockScreen).toHaveBeenCalledWith(ocr, "행복장애인복지관");
        });

        it("OCR 이 실패해도 접수는 진행하고 판별 필드를 비워 둔다 (트리거가 직접 OCR)", async () => {
            mockAnalyze.mockRejectedValue(new Error("Gemini 503"));

            const result = await call();

            expect(result).toMatchObject({ success: true, orgId: "org-auto-id" });
            const doc = mockSet.mock.calls[0][0];
            expect(doc.status).toBe("pending");
            expect(doc).not.toHaveProperty("aiVerifyDetail");
            expect(doc).not.toHaveProperty("screening");
            expect(mockShouldBlock).not.toHaveBeenCalled();
        });
    });

    describe("접수", () => {
        it("증빙을 기관 경로에 저장하고 다운로드 URL 을 돌려준다", async () => {
            const result = await call();

            expect(mockFile).toHaveBeenCalledWith("organizations/org-auto-id/uniqueNumberImage.jpg");
            const [buffer, opts] = mockSave.mock.calls[0];
            expect(buffer.toString()).toBe("fake-image-bytes");
            expect(opts.metadata).toEqual({ contentType: "image/jpeg", metadata: { firebaseStorageDownloadTokens: "token-uuid" } });
            expect(result.uniqueNumberImageUrl).toBe(
                "https://firebasestorage.googleapis.com/v0/b/demo.appspot.com/o/" +
                "organizations%2Forg-auto-id%2FuniqueNumberImage.jpg?alt=media&token=token-uuid",
            );
        });

        it("PDF 는 .pdf 확장자로 저장한다", async () => {
            await call(payload({ imageMimeType: "application/pdf" }));
            expect(mockFile).toHaveBeenCalledWith("organizations/org-auto-id/uniqueNumberImage.pdf");
        });

        it("pending 문서에 정규화한 신청 정보·동의 버전·판별 결과를 기록한다", async () => {
            await call();

            expect(mockSet).toHaveBeenCalledWith(expect.objectContaining({
                name: "행복장애인복지관",
                applicantName: "홍길동",
                applicantEmail: "applicant@example.org",
                message: "잘 부탁드립니다",
                status: "pending",
                aiVerified: false, // 최종 확정은 자동 승인 트리거가 한다
                applicantUid: "anonymous-app",
                uniqueNumber: "123-82-00000",
                aiVerifyDetail: expect.objectContaining({ uniqueNumber: "123-82-00000", nameMatch: true }),
                screening: { verdict: "pass", code: "NONPROFIT_CONFIRMED", checkedAt: "SERVER_TS" },
                consents: {
                    terms: { agreed: true, version: TERMS_VERSION, agreedAt: "SERVER_TS" },
                    privacy: { agreed: true, version: PRIVACY_VERSION, agreedAt: "SERVER_TS" },
                },
            }));
        });
    });

    describe("오류 전달·로그", () => {
        it("Storage 저장이 실패하면 internal 로 감싸 전달한다", async () => {
            mockSave.mockRejectedValue(new Error("bucket unavailable"));
            await expect(call()).rejects.toMatchObject({ code: "internal", message: expect.stringContaining("시스템 오류") });
            expect(mockSet).not.toHaveBeenCalled();
        });

        it("어떤 로그에도 이메일 평문을 남기지 않는다", async () => {
            mockAnalyze.mockRejectedValueOnce(new Error("Gemini 503")); // WARNING 로그 경로 포함
            await call();
            mockSave.mockRejectedValueOnce(new Error("bucket unavailable")); // ERROR 로그 경로 포함
            await call().catch(() => undefined);

            expect(mockLog).toHaveBeenCalled();
            for (const [, , , extra] of mockLog.mock.calls) {
                expect(JSON.stringify(extra ?? {})).not.toContain("applicant@example.org");
            }
        });
    });
});
