/**
 * autoApproveOrgApplication — 신규 기관 신청 자동 승인 트리거 단위 테스트.
 *
 * Firestore·OCR·발송을 목킹해 에뮬레이터 없이 CI(`npm test`)에서 실행된다.
 * 트리거는 v2 CloudFunction 의 `.run(event)` 로 직접 호출한다.
 *
 * 고정하는 보장 (소스 주석의 "엄격 기준"·멱등성 설계):
 *  - 대상 아님(pending 아님·검증 완료·증빙 없음·이미 처리됨)이면 OCR 비용을 쓰지 않는다
 *  - 승인 조건은 AND: 이름 일치(aiVerified) + 비영리 + 중복 고유번호 없음 — 하나라도 빠지면 pending 유지
 *  - 자동 거절은 없다 — 미충족·실패 모두 pending 유지 (fail-safe)
 *  - OCR 중 상태가 바뀌었으면(수동 승인 등) 트랜잭션이 중단하고 발송하지 않는다
 *  - 알림톡/이메일 발송은 승인을 실제로 성사시킨 실행에서만 1회
 *  - 문서에 적힌 aiVerifyDetail 은 판정에 쓰지 않는다 — 항상 서버 OCR, 증빙은 자기 기관 폴더만
 */

// ── 목킹: 메모리 Firestore (organizations 컬렉션) ─────────────────────────
type Doc = Record<string, unknown>;
const orgs = new Map<string, Doc>();
/** 트랜잭션 콜백 직전에 끼워 넣을 상태 변경 (OCR 도중 수동 승인 재현용) */
let beforeTx: (() => void) | null = null;

type Ref = { kind: "doc"; id: string };
type Query = { kind: "query"; filters: Array<[string, string, unknown]> };

function runQuery(q: Query) {
    const docs = [...orgs.entries()]
        .filter(([, d]) => q.filters.every(([field, op, value]) =>
            op === "==" ? d[field] === value : (value as unknown[]).includes(d[field])))
        .map(([id, d]) => ({ id, data: () => d }));
    return { docs, empty: docs.length === 0 };
}

function makeQuery(filters: Query["filters"]) {
    const q: Query & { where: (f: string, op: string, v: unknown) => ReturnType<typeof makeQuery> } = {
        kind: "query",
        filters,
        where: (f, op, v) => makeQuery([...filters, [f, op, v]]),
    };
    return q;
}

jest.mock("firebase-admin/firestore", () => ({
    getFirestore: () => ({
        doc: (p: string) => {
            const id = p.split("/")[1];
            return {
                kind: "doc", id,
                get: async () => ({ exists: orgs.has(id), data: () => orgs.get(id) }),
            };
        },
        collection: () => ({ where: (f: string, op: string, v: unknown) => makeQuery([[f, op, v]]) }),
        runTransaction: async <T>(fn: (tx: unknown) => Promise<T>) => {
            beforeTx?.();
            const writes: Array<() => void> = [];
            const tx = {
                get: async (target: Ref | Query) => target.kind === "doc"
                    ? { exists: orgs.has(target.id), data: () => orgs.get(target.id) }
                    : runQuery(target),
                update: (ref: Ref, patch: Doc) => {
                    writes.push(() => orgs.set(ref.id, { ...(orgs.get(ref.id) ?? {}), ...patch }));
                },
            };
            const result = await fn(tx);
            writes.forEach(w => w());
            return result;
        },
    }),
    FieldValue: { serverTimestamp: () => "SERVER_TS" },
    Timestamp: { now: () => "ISSUED_TS" },
}));

const mockAnalyze = jest.fn();
const mockDownload = jest.fn();
jest.mock("../utils/orgDocumentOcr", () => ({
    analyzeOrgDocument: (...a: unknown[]) => mockAnalyze(...a),
    downloadFileAsBase64: (...a: unknown[]) => mockDownload(...a),
    // 경로 검증은 실제 구현을 쓴다 — 보안 경계라 목으로 대체하면 테스트가 의미를 잃는다.
    parseOrgStoragePath: jest.requireActual("../utils/orgDocumentOcr").parseOrgStoragePath,
}));
// 자동 승인 판정(autoApprovalBlocker)은 실제 구현을 쓴다 — 보안 경계라 목으로 대체하면 테스트가 의미를 잃는다.
const mockSideEffects = jest.fn();
jest.mock("../utils/sendApprovalSideEffects", () => ({
    sendApprovalSideEffects: (...a: unknown[]) => mockSideEffects(...a),
}));
jest.mock("../utils/secretParams", () => ({
    ANTHROPIC_API_KEY: { value: () => "anthropic-key" },
    GEMINI_API_KEY: { value: () => "gemini-key" },
    aiKeys: () => ({ anthropic: "anthropic-key", gemini: "gemini-key" }),
    GMAIL_APP_PASSWORD: { value: () => "" },
    ALIMTALK_PROXY_TOKEN: { value: () => "" },
}));
const mockCaptureError = jest.fn();
jest.mock("../utils/sentry", () => ({ captureError: (...a: unknown[]) => mockCaptureError(...a) }));

import { autoApproveOrgApplication } from "../triggers/autoApproveOrgApplication";

const ORG_ID = "org-new";
const IMAGE_URL =
    "https://firebasestorage.googleapis.com/v0/b/demo.appspot.com/o/organizations%2Forg-new%2Fcert.jpg?alt=media&token=t";

const application = (patch: Doc = {}): Doc => ({
    name: "행복장애인복지관",
    status: "pending",
    uniqueNumberImageUrl: IMAGE_URL,
    applicantPhone: "010-0000-0000",
    ...patch,
});

const ocrResult = (patch: Doc = {}) => ({
    documentType: "고유번호증",
    uniqueNumber: "123-82-00008",
    extractedName: "행복장애인복지관",
    nameMatch: true,
    address: "서울시",
    aiVerified: true,
    documentCategory: "고유번호증",
    entityType: "비영리",
    raw: "",
    ...patch,
});

/** 문서 생성 이벤트를 흉내 내 트리거 실행. 이벤트 스냅샷은 생성 시점 데이터(라이브 문서와 별개) */
async function fire(created: Doc = application()) {
    if (!orgs.has(ORG_ID)) orgs.set(ORG_ID, { ...created });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    await (autoApproveOrgApplication as any).run({ data: { data: () => created }, params: { orgId: ORG_ID } });
}
const org = () => orgs.get(ORG_ID);

describe("autoApproveOrgApplication", () => {
    beforeEach(() => {
        orgs.clear();
        beforeTx = null;
        jest.clearAllMocks();
        mockDownload.mockResolvedValue({ base64: "BASE64", mimeType: "image/jpeg" });
        mockAnalyze.mockResolvedValue(ocrResult());
        mockSideEffects.mockResolvedValue(undefined);
        jest.spyOn(console, "log").mockImplementation(() => undefined);
        jest.spyOn(console, "error").mockImplementation(() => undefined);
        jest.spyOn(console, "warn").mockImplementation(() => undefined);
    });

    describe("대상 아님 — OCR 비용을 쓰지 않는다", () => {
        it.each([
            ["pending 이 아닌 문서", { status: "approved" }],
            ["이미 검증된 문서", { aiVerified: true }],
            ["증빙서류가 없는 문서", { uniqueNumberImageUrl: undefined }],
        ])("%s는 무시한다", async (_label, patch) => {
            await fire(application(patch));
            expect(mockAnalyze).not.toHaveBeenCalled();
            expect(mockSideEffects).not.toHaveBeenCalled();
        });

        it("라이브 문서가 이미 처리됐으면(재전달·수동 승인) 조기 종료한다", async () => {
            orgs.set(ORG_ID, application({ status: "approved", inviteCode: "MANUAL" }));
            await fire(application());
            expect(mockAnalyze).not.toHaveBeenCalled();
            expect(org()?.inviteCode).toBe("MANUAL");
        });
    });

    describe("자동 승인", () => {
        it("모든 조건을 만족하면 승인하고 초대코드를 발급해 1회 발송한다", async () => {
            await fire();

            expect(org()).toMatchObject({
                status: "approved",
                approvedAt: "SERVER_TS",
                aiVerified: true,
                uniqueNumber: "123-82-00008",
            });
            // CSPRNG 6자리, 혼동 문자(O/0/I/1) 제외 알파벳 + 발급 시각 (utils/inviteCode.ts)
            expect(org()?.inviteCode).toMatch(/^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{6}$/);
            expect(org()?.inviteCodeIssuedAt).toBe("ISSUED_TS");
            expect(mockSideEffects).toHaveBeenCalledTimes(1);
            expect(mockSideEffects).toHaveBeenCalledWith(ORG_ID, expect.any(Object), org()?.inviteCode, "AutoApprove");
        });

        it("Storage 다운로드 URL 을 객체 경로로 바꿔 서류를 내려받는다", async () => {
            await fire();
            expect(mockDownload).toHaveBeenCalledWith("organizations/org-new/cert.jpg");
            expect(mockAnalyze).toHaveBeenCalledWith("BASE64", "image/jpeg", "행복장애인복지관", { anthropic: "anthropic-key", gemini: "gemini-key" });
        });

        it("중복 검사에 자기 자신만 걸리면 승인한다", async () => {
            await fire();
            expect(org()?.status).toBe("approved");
        });
    });

    describe("위조 방어 — 문서에 적힌 판정값을 믿지 않는다", () => {
        const forgedDetail = {
            documentType: "고유번호증", uniqueNumber: "999-82-99999",
            extractedName: "행복장애인복지관", nameMatch: true,
        };

        it("aiVerifyDetail 이 이미 적혀 있어도 서버가 직접 OCR 한다", async () => {
            await fire(application({ aiVerifyDetail: forgedDetail }));
            expect(mockDownload).toHaveBeenCalledWith("organizations/org-new/cert.jpg");
            expect(mockAnalyze).toHaveBeenCalledTimes(1);
        });

        it("위조한 nameMatch:true 가 있어도 실제 OCR 이 불일치면 승인·발송하지 않는다", async () => {
            mockAnalyze.mockResolvedValue(ocrResult({ nameMatch: false, aiVerified: false, extractedName: "다른기관" }));

            await fire(application({ aiVerifyDetail: forgedDetail }));

            expect(org()?.status).toBe("pending");
            expect(org()?.inviteCode).toBeUndefined();
            // 기록되는 판정값도 위조값이 아니라 서버 OCR 결과로 덮인다
            expect(org()).toMatchObject({ aiVerified: false, aiVerifyDetail: { nameMatch: false, extractedName: "다른기관" } });
            expect(mockSideEffects).not.toHaveBeenCalled();
        });

        it.each([
            ["타 기관 폴더", "https://firebasestorage.googleapis.com/v0/b/demo/o/organizations%2Fvictim-org%2Fcert.jpg?alt=media"],
            ["경로 탈출", "organizations/org-new/../victim-org/cert.jpg"],
            ["기관 폴더 밖", "feedbacks/attacker/x.jpg"],
        ])("증빙 경로가 %s 이면 내려받지도 승인하지도 않는다", async (_label, url) => {
            await fire(application({ uniqueNumberImageUrl: url }));
            expect(mockDownload).not.toHaveBeenCalled();
            expect(mockAnalyze).not.toHaveBeenCalled();
            expect(org()?.status).toBe("pending");
            expect(mockSideEffects).not.toHaveBeenCalled();
        });
    });

    describe("엄격 기준 — 하나라도 불충족이면 pending 유지 (자동 거절 없음)", () => {
        it("서류상 기관명이 다르면(aiVerified=false) 승인하지 않고 OCR 결과만 기록한다", async () => {
            mockAnalyze.mockResolvedValue(ocrResult({ nameMatch: false, aiVerified: false, extractedName: "다른기관" }));

            await fire();

            expect(org()?.status).toBe("pending");
            expect(org()?.inviteCode).toBeUndefined();
            expect(org()).toMatchObject({ aiVerified: false, aiVerifyDetail: { extractedName: "다른기관", nameMatch: false } });
            expect(mockSideEffects).not.toHaveBeenCalled();
        });

        it("비영리 문서로 판별되지 않으면 승인하지 않는다 (사업자등록증 + 서류상 이름에 비영리 신호 부족)", async () => {
            mockAnalyze.mockResolvedValue(ocrResult({
                documentType: "사업자등록증", documentCategory: "사업자등록증", uniqueNumber: "123-89-00007",
            }));
            await fire();
            expect(org()?.status).toBe("pending");
            expect(mockSideEffects).not.toHaveBeenCalled();
        });

        it.each([
            ["검증숫자가 틀린 번호", "123-82-00000"],
            ["형식이 아닌 번호", "12-3456"],
            ["영리법인 번호(가운데 81)", "123-81-00001"],
            ["영리법인 번호(가운데 86)", "123-86-00006"],
        ])("%s 이면 고유번호증이라도 승인하지 않는다", async (_label, uniqueNumber) => {
            mockAnalyze.mockResolvedValue(ocrResult({ uniqueNumber }));
            await fire();
            expect(org()?.status).toBe("pending");
            expect(org()?.inviteCode).toBeUndefined();
            expect(mockSideEffects).not.toHaveBeenCalled();
        });

        it("신청 기관명에 비영리 키워드를 덧붙여도 영리 회사 서류는 승인하지 않는다 (2026-12 보안 점검)", async () => {
            mockAnalyze.mockResolvedValue(ocrResult({
                documentType: "사업자등록증", documentCategory: "사업자등록증",
                uniqueNumber: "124-81-00998", extractedName: "(주)엑스", entityType: "영리",
            }));
            await fire(application({ name: "사회복지법인 사단법인 비영리 사회적협동조합 복지센터 (주)엑스" }));
            expect(org()?.status).toBe("pending");
            expect(mockSideEffects).not.toHaveBeenCalled();
        });

        it("서류상 이름을 신청명이 감싸면(덧붙여 늘린 신청명) 불일치로 보고 승인하지 않는다", async () => {
            await fire(application({ name: "비영리 행복장애인복지관 공식" }));
            expect(org()?.status).toBe("pending");
            expect(mockSideEffects).not.toHaveBeenCalled();
        });

        it("서류상 이름이 법인명까지 담아 더 길면 일치로 보고 승인한다", async () => {
            mockAnalyze.mockResolvedValue(ocrResult({ extractedName: "사회복지법인 행복재단 행복장애인복지관" }));
            await fire();
            expect(org()?.status).toBe("approved");
        });

        it.each(["pending", "approved"])("같은 고유번호의 %s 기관이 있으면 승인을 보류한다", async (status) => {
            orgs.set("org-existing", { name: "기존기관", status, uniqueNumber: "123-82-00008" });

            await fire();

            expect(org()?.status).toBe("pending");
            expect(org()?.uniqueNumber).toBe("123-82-00008"); // 수동 검토용 기록은 남긴다
            expect(mockSideEffects).not.toHaveBeenCalled();
        });

        it("같은 고유번호라도 거절·탈퇴한 기관은 중복으로 보지 않는다", async () => {
            orgs.set("org-rejected", { name: "옛기관", status: "rejected", uniqueNumber: "123-82-00008" });
            await fire();
            expect(org()?.status).toBe("approved");
        });
    });

    describe("멱등성·실패", () => {
        it("OCR 도중 수동 승인됐으면 트랜잭션이 중단하고 초대코드를 덮어쓰지 않으며 발송하지 않는다", async () => {
            beforeTx = () => orgs.set(ORG_ID, { ...org(), status: "approved", inviteCode: "MANUAL" });

            await fire();

            expect(org()).toMatchObject({ status: "approved", inviteCode: "MANUAL" });
            expect(org()?.aiVerifyDetail).toBeUndefined();
            expect(mockSideEffects).not.toHaveBeenCalled();
        });

        it("OCR 이 실패하면 pending 을 유지하고 오류를 보고한다", async () => {
            mockAnalyze.mockRejectedValue(new Error("Gemini 503"));

            await fire();

            expect(org()?.status).toBe("pending");
            expect(mockCaptureError).toHaveBeenCalledWith(expect.any(Error), { context: "autoApproveOrgApplication", orgId: ORG_ID });
            expect(mockSideEffects).not.toHaveBeenCalled();
        });

        it("발송이 실패해도 승인은 유지되고 오류를 보고한다", async () => {
            mockSideEffects.mockRejectedValue(new Error("alimtalk down"));

            await fire();

            expect(org()?.status).toBe("approved");
            expect(mockCaptureError).toHaveBeenCalledTimes(1);
        });
    });
});
