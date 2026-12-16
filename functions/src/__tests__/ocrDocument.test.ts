/**
 * ocrDocument — 서류 재분석 콜러블 단위 테스트.
 *
 * 고정하는 보장 (2026-12 보안 점검):
 *  - 로그인만으로는 부를 수 없다 — superAdmin(신청 서류 재분석 화면)만 Gemini 를 쓸 수 있다
 *  - 직접 보낸 데이터(imageBase64)는 이미지·PDF 형식만 Gemini 로 넘긴다
 *  - 횟수 제한 저장소가 고장 나도 통과시키지 않는다(failClosed)
 */

const mockRateLimit = jest.fn();
jest.mock("../utils/rateLimit", () => ({ checkRateLimitByUid: (...a: unknown[]) => mockRateLimit(...a) }));

const mockAnalyze = jest.fn();
const mockDownload = jest.fn();
jest.mock("../utils/orgDocumentOcr", () => ({
    analyzeOrgDocument: (...a: unknown[]) => mockAnalyze(...a),
    downloadFileAsBase64: (...a: unknown[]) => mockDownload(...a),
}));

jest.mock("firebase-admin/firestore", () => ({
    getFirestore: () => ({
        collection: () => ({ doc: () => ({ get: async () => ({ exists: false, data: () => undefined }) }) }),
    }),
}));

jest.mock("firebase-functions/params", () => ({
    defineSecret: (name: string) => ({ value: () => (name === "ANTHROPIC_API_KEY" ? "anthropic-key" : "gemini-key") }),
}));

import fft from "firebase-functions-test";
import { ocrDocument } from "../api/ocrDocument";

const testEnv = fft({ projectId: "demo-ocr-document" });
const wrapped = testEnv.wrap(ocrDocument);

type Data = Record<string, unknown>;
const call = (data: Data, token: Data = { role: "superAdmin" }, uid = "sa-1") =>
    wrapped({ data, auth: { uid, token } } as never);

describe("ocrDocument", () => {
    afterAll(() => testEnv.cleanup());
    beforeEach(() => {
        jest.clearAllMocks();
        mockRateLimit.mockResolvedValue(undefined);
        mockAnalyze.mockResolvedValue({ aiVerified: true });
        mockDownload.mockResolvedValue({ base64: "BASE64", mimeType: "image/jpeg" });
        jest.spyOn(console, "error").mockImplementation(() => undefined);
    });

    it("로그인하지 않으면 거부한다", async () => {
        await expect(wrapped({ data: { imageBase64: "x" } } as never)).rejects.toMatchObject({ code: "unauthenticated" });
        expect(mockAnalyze).not.toHaveBeenCalled();
    });

    it.each([
        ["기관 소속이 없는 구글 계정", {}],
        ["기관 직원", { role: "employee", orgId: "org-a" }],
        ["기관 관리자", { role: "admin", orgId: "org-a" }],
    ])("%s 은 부를 수 없다 — Gemini 를 호출하지 않는다", async (_label, token) => {
        await expect(call({ imageBase64: "AAAA", mimeType: "image/png" }, token)).rejects.toMatchObject({
            code: "permission-denied",
        });
        expect(mockRateLimit).not.toHaveBeenCalled();
        expect(mockAnalyze).not.toHaveBeenCalled();
    });

    it("횟수 제한은 저장소 장애 때 거부하는 방식(failClosed)으로 검사한다", async () => {
        await call({ storagePath: "organizations/org-a/cert.jpg", orgName: "행복복지관" });
        expect(mockRateLimit).toHaveBeenCalledWith("ocrDocument", "sa-1", expect.any(Number), expect.any(Number), { failClosed: true });
    });

    it.each(["text/plain", "application/octet-stream", "image/svg+xml"])(
        "직접 보낸 데이터의 형식이 %s 이면 Gemini 로 넘기지 않는다",
        async (mimeType) => {
            await expect(call({ imageBase64: "AAAA", mimeType })).rejects.toMatchObject({ code: "invalid-argument" });
            expect(mockAnalyze).not.toHaveBeenCalled();
        },
    );

    it("superAdmin 은 저장된 증빙을 재분석할 수 있다", async () => {
        await expect(call({ storagePath: "organizations/org-a/cert.jpg", orgName: "행복복지관" })).resolves.toEqual({ aiVerified: true });
        expect(mockDownload).toHaveBeenCalledWith("organizations/org-a/cert.jpg");
        expect(mockAnalyze).toHaveBeenCalledWith("BASE64", "image/jpeg", "행복복지관", { anthropic: "anthropic-key", gemini: "gemini-key" });
    });
});
