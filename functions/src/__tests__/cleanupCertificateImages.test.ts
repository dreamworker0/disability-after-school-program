/**
 * 증빙 사본 파기 대상 판정 회귀 테스트.
 *
 * 예전 구현은 `where("status","==","approved").where("approvedAt","<=",cutoff)` 로 대상을
 * 골랐다. 그 쿼리는 두 가지를 통째로 놓친다:
 *   1. 반려(`rejected`)된 신청 — autoPurgeOrgs(deleted/withdrawn)에도 안 걸려 영구 보관됐다.
 *   2. approvedAt 필드가 없는 승인 기관 — Firestore 부등호 필터는 정렬 필드가 없는 문서를
 *      결과에서 제외한다.
 * 아래 케이스들이 그 두 구멍을 고정한다.
 *
 * 반대 방향의 사고도 고정한다: 심사 대기(`pending`) 신청은 날짜와 무관하게 절대 지우지 않는다.
 * (지우면 슈퍼관리자가 심사 화면에서 고유번호증을 볼 수 없고 OCR 재검증도 막힌다.
 *  반려→대기 되돌리기는 rejectedAt 을 null 로 비우므로 날짜만 보면 되돌린 신청이 지워진다.)
 *
 * 후반부는 Firestore·Storage 를 메모리로 목킹하고 v2 스케줄 함수의 `.run()` 으로 직접 호출해
 * 실제 파일 삭제·URL 초기화 여부를 확인한다.
 */
type Doc = Record<string, unknown>;
const orgs = new Map<string, Doc>();
/** Storage 에 존재하는 파일 경로 */
const files = new Set<string>();
const deletedFiles: string[] = [];

jest.mock("firebase-admin/firestore", () => ({
    getFirestore: () => ({
        collection: (name: string) => {
            if (name !== "organizations") throw new Error(`unexpected collection ${name}`);
            const q = {
                select: () => q,
                get: async () => ({
                    docs: [...orgs.entries()].map(([id, d]) => ({
                        id,
                        data: () => d,
                        ref: {
                            update: async (patch: Doc) => {
                                orgs.set(id, { ...orgs.get(id), ...patch });
                            },
                        },
                    })),
                }),
            };
            return q;
        },
    }),
}));
jest.mock("firebase-admin/storage", () => ({
    getStorage: () => ({
        bucket: () => ({
            file: (path: string) => ({
                exists: async () => [files.has(path)],
                delete: async () => {
                    files.delete(path);
                    deletedFiles.push(path);
                },
            }),
        }),
    }),
}));

import {
    shouldCleanupCertificate,
    cleanupCertificateImages,
    CERTIFICATE_RETENTION_DAYS,
} from "../scheduler/cleanupCertificateImages";

const NOW = new Date("2026-08-17T00:00:00.000Z");
const daysAgo = (n: number) => new Date(NOW.getTime() - n * 24 * 60 * 60 * 1000);

/** Firestore Timestamp 흉내 */
const ts = (d: Date) => ({ toDate: () => d });

describe("shouldCleanupCertificate", () => {
    it("보유기간은 30일이다", () => {
        expect(CERTIFICATE_RETENTION_DAYS).toBe(30);
    });

    it("승인 후 30일이 지났으면 지운다", () => {
        expect(shouldCleanupCertificate({ status: "approved", approvedAt: ts(daysAgo(31)) }, NOW)).toBe(true);
    });

    it("승인 후 30일이 안 지났으면 남긴다", () => {
        expect(shouldCleanupCertificate({ status: "approved", approvedAt: ts(daysAgo(29)) }, NOW)).toBe(false);
    });

    it("반려된 신청도 rejectedAt 기준으로 파기 대상이 된다", () => {
        expect(shouldCleanupCertificate({ status: "rejected", rejectedAt: ts(daysAgo(31)) }, NOW)).toBe(true);
        expect(shouldCleanupCertificate({ status: "rejected", rejectedAt: ts(daysAgo(1)) }, NOW)).toBe(false);
    });

    it("approvedAt 이 없으면 createdAt 으로 판정한다 (부등호 필터가 통째로 빼던 문서)", () => {
        expect(shouldCleanupCertificate({ status: "approved", createdAt: ts(daysAgo(60)) }, NOW)).toBe(true);
        expect(shouldCleanupCertificate({ status: "approved", createdAt: ts(daysAgo(3)) }, NOW)).toBe(false);
    });

    it("approvedAt 이 rejectedAt·createdAt 보다 우선한다", () => {
        // 최근에 승인됐다면 오래된 접수일 때문에 지우면 안 된다
        expect(shouldCleanupCertificate(
            { status: "approved", approvedAt: ts(daysAgo(2)), createdAt: ts(daysAgo(90)) },
            NOW,
        )).toBe(false);
    });

    it("기준시각을 하나도 읽을 수 없으면 지운다 (무기한 보관 방지)", () => {
        expect(shouldCleanupCertificate({ status: "approved" }, NOW)).toBe(true);
        expect(shouldCleanupCertificate({ status: "approved", approvedAt: "판독불가" }, NOW)).toBe(true);
    });

    it("ISO 문자열·Date 타임스탬프도 그대로 판독한다", () => {
        expect(shouldCleanupCertificate({ status: "approved", approvedAt: daysAgo(31).toISOString() }, NOW)).toBe(true);
        expect(shouldCleanupCertificate({ status: "approved", approvedAt: daysAgo(31) }, NOW)).toBe(true);
    });
});

describe("shouldCleanupCertificate — 심사 대기 보호", () => {
    it("pending 은 30일이 지나도 지우지 않는다", () => {
        expect(shouldCleanupCertificate({ status: "pending", createdAt: ts(daysAgo(90)) }, NOW)).toBe(false);
    });

    it("pending 은 기준시각이 하나도 없어도 지우지 않는다", () => {
        expect(shouldCleanupCertificate({ status: "pending" }, NOW)).toBe(false);
    });

    it("상태가 없거나 모르는 값이면 대기로 보고 남긴다 (클라이언트 스키마 catch('pending')과 동일)", () => {
        expect(shouldCleanupCertificate({ createdAt: ts(daysAgo(90)) }, NOW)).toBe(false);
        expect(shouldCleanupCertificate({ status: "reviewing", createdAt: ts(daysAgo(90)) }, NOW)).toBe(false);
    });

    it("withdrawn·deleted 는 파기 대상이다", () => {
        expect(shouldCleanupCertificate({ status: "withdrawn", createdAt: ts(daysAgo(31)) }, NOW)).toBe(true);
        expect(shouldCleanupCertificate({ status: "deleted", createdAt: ts(daysAgo(31)) }, NOW)).toBe(true);
    });
});

describe("cleanupCertificateImages 스케줄러", () => {
    const realNow = Date.now();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const run = () => (cleanupCertificateImages as any).run({});
    const url = (id: string) => `https://storage.example/organizations/${id}/uniqueNumberImage.jpg`;
    const ago = (n: number) => ts(new Date(realNow - n * 24 * 60 * 60 * 1000));

    function seed(id: string, data: Doc, ext: "jpg" | "pdf" = "jpg") {
        orgs.set(id, { name: id, uniqueNumberImageUrl: url(id), ...data });
        files.add(`organizations/${id}/uniqueNumberImage.${ext}`);
    }
    const kept = (id: string) =>
        orgs.get(id)?.uniqueNumberImageUrl === url(id) &&
        !deletedFiles.some((p) => p.startsWith(`organizations/${id}/`));
    const cleaned = (id: string) =>
        orgs.get(id)?.uniqueNumberImageUrl === "" &&
        deletedFiles.some((p) => p.startsWith(`organizations/${id}/`));

    beforeEach(() => {
        orgs.clear();
        files.clear();
        deletedFiles.length = 0;
        jest.spyOn(console, "log").mockImplementation(() => undefined);
        jest.spyOn(console, "error").mockImplementation(() => undefined);
    });
    afterEach(() => jest.restoreAllMocks());

    it("30일 넘은 pending 신청의 서류는 지우지 않는다", async () => {
        seed("pending-old", { status: "pending", createdAt: ago(45) });
        await run();
        expect(kept("pending-old")).toBe(true);
    });

    it("기준시각이 하나도 없는 pending 신청도 지우지 않는다", async () => {
        seed("pending-nodate", { status: "pending" });
        await run();
        expect(kept("pending-nodate")).toBe(true);
    });

    it("반려→대기로 되돌린 오래된 신청(rejectedAt null)은 지우지 않는다", async () => {
        seed("reverted", { status: "pending", rejectedAt: null, createdAt: ago(120) });
        await run();
        expect(kept("reverted")).toBe(true);
    });

    it("승인 후 30일 넘은 기관은 파일을 지우고 URL 을 비운다", async () => {
        seed("approved-old", { status: "approved", approvedAt: ago(31), createdAt: ago(40) });
        await run();
        expect(cleaned("approved-old")).toBe(true);
        expect(deletedFiles).toContain("organizations/approved-old/uniqueNumberImage.jpg");
    });

    it("반려 후 30일 넘은 신청도 지운다 (PDF 사본 포함)", async () => {
        seed("rejected-old", { status: "rejected", rejectedAt: ago(31), createdAt: ago(40) }, "pdf");
        await run();
        expect(cleaned("rejected-old")).toBe(true);
        expect(deletedFiles).toContain("organizations/rejected-old/uniqueNumberImage.pdf");
    });

    it("최근 승인된 기관은 남긴다", async () => {
        seed("approved-recent", { status: "approved", approvedAt: ago(5), createdAt: ago(60) });
        await run();
        expect(kept("approved-recent")).toBe(true);
    });

    it("한 번의 실행에서 대상만 골라 지운다", async () => {
        seed("pending-old", { status: "pending", createdAt: ago(45) });
        seed("approved-old", { status: "approved", approvedAt: ago(31) });
        seed("approved-recent", { status: "approved", approvedAt: ago(5) });
        await run();
        expect(kept("pending-old")).toBe(true);
        expect(cleaned("approved-old")).toBe(true);
        expect(kept("approved-recent")).toBe(true);
    });
});
