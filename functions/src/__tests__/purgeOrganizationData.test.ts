/**
 * purgeOrganizationData 단위 테스트 — 삭제 대상 목록과 순서를 검증한다.
 * (실제 Firestore 동작은 에뮬레이터 테스트 영역)
 */
const deletedCollections: string[] = [];
const recursiveDeletes: string[] = [];

const makeDocRef = (collectionName: string, id: string) => ({
    id,
    path: `${collectionName}/${id}`,
});

// 컬렉션마다 문서 1건씩 있다고 가정
const mockDb = {
    collection: jest.fn((name: string) => ({
        where: jest.fn(() => ({
            select: jest.fn(() => ({
                get: jest.fn().mockResolvedValue({
                    empty: false,
                    size: 1,
                    docs: [{ ref: makeDocRef(name, `${name}-doc`) }],
                }),
            })),
        })),
        doc: jest.fn((id: string) => makeDocRef(name, id)),
    })),
    bulkWriter: jest.fn(() => ({
        delete: (ref: { path: string }) => {
            deletedCollections.push(ref.path.split("/")[0]);
            return Promise.resolve();
        },
        close: jest.fn().mockResolvedValue(undefined),
    })),
    recursiveDelete: jest.fn(async (ref: { path: string }) => {
        recursiveDeletes.push(ref.path.split("/")[0]);
    }),
};

jest.mock("firebase-admin/firestore", () => ({
    getFirestore: () => mockDb,
}));

// Storage 목 — 기관 폴더(고유번호증 사본 등)까지 지우는지 검증한다.
let storageFiles: { name: string }[] = [];
let getFilesShouldThrow = false;
const deleteFilesCalls: { prefix?: string }[] = [];
const getFilesCalls: { prefix?: string }[] = [];

const mockBucket = {
    getFiles: jest.fn(async (opts: { prefix?: string }) => {
        getFilesCalls.push(opts);
        if (getFilesShouldThrow) throw new Error("bucket unavailable");
        return [storageFiles];
    }),
    deleteFiles: jest.fn(async (opts: { prefix?: string }) => {
        deleteFilesCalls.push(opts);
    }),
};

jest.mock("firebase-admin/storage", () => ({
    getStorage: () => ({ bucket: () => mockBucket }),
}));

import {
    purgeOrganizationData,
    summarizePurge,
    ORG_SCOPED_COLLECTIONS,
} from "../utils/purgeOrganizationData";

describe("ORG_SCOPED_COLLECTIONS", () => {
    it("컬렉션별 격리 필드명이 docs/firestore-field-naming.md 와 일치한다", () => {
        const fieldOf = (name: string) =>
            ORG_SCOPED_COLLECTIONS.find((c) => c.collection === name)?.orgField;

        // organizationId 를 쓰는 예외 컬렉션들
        expect(fieldOf("users")).toBe("organizationId");
        expect(fieldOf("classMatchings")).toBe("organizationId");
        expect(fieldOf("notifications")).toBe("organizationId");
        expect(fieldOf("feedbacks")).toBe("organizationId");
        // 나머지는 orgId
        expect(fieldOf("beneficiaries")).toBe("orgId");
        expect(fieldOf("activityRecords")).toBe("orgId");
        expect(fieldOf("voucherPayments")).toBe("orgId");
    });

    it("서브컬렉션이 있는 beneficiaries 는 재귀 삭제로 표시돼 있다", () => {
        const beneficiaries = ORG_SCOPED_COLLECTIONS.find((c) => c.collection === "beneficiaries");
        expect(beneficiaries?.recursive).toBe(true);
    });
});

describe("purgeOrganizationData", () => {
    beforeEach(() => {
        deletedCollections.length = 0;
        recursiveDeletes.length = 0;
        deleteFilesCalls.length = 0;
        getFilesCalls.length = 0;
        storageFiles = [{ name: "organizations/org1/uniqueNumberImage.jpg" }];
        getFilesShouldThrow = false;
        jest.clearAllMocks();
    });

    it("모든 기관 종속 컬렉션을 지우고 기관 문서를 마지막에 지운다", async () => {
        const results = await purgeOrganizationData("org1");

        // 도메인 데이터가 먼저, 기관 문서가 마지막
        expect(recursiveDeletes[recursiveDeletes.length - 1]).toBe("organizations");

        const touched = new Set([...deletedCollections, ...recursiveDeletes]);
        for (const target of ORG_SCOPED_COLLECTIONS) {
            expect(touched.has(target.collection)).toBe(true);
        }

        // 결과에 Storage + 기관 문서까지 포함
        expect(results).toHaveLength(ORG_SCOPED_COLLECTIONS.length + 2);
        expect(results[results.length - 1]).toEqual({ collection: "organizations", deleted: 1 });
    });

    // Firestore 문서만 지우면 고유번호증 사본은 Storage 에 그대로 남는다. 그 다운로드 URL 은
    // `?alt=media&token=...` 형식이라 storage.rules 를 우회하므로, 파기했다고 알린 개인정보가
    // 토큰을 아는 누구에게나 계속 열려 있게 된다.
    it("기관 폴더의 Storage 파일도 지운다", async () => {
        const results = await purgeOrganizationData("org1");

        expect(mockBucket.deleteFiles).toHaveBeenCalledWith(
            expect.objectContaining({ prefix: "organizations/org1/" }),
        );
        expect(results).toContainEqual({ collection: "storage", deleted: 1 });
    });

    it("Storage 삭제를 기관 문서 삭제보다 먼저 한다 (실패 시 재시도 가능하도록)", async () => {
        let organizationsDeletedAt = -1;
        mockDb.recursiveDelete.mockImplementation(async (ref: { path: string }) => {
            recursiveDeletes.push(ref.path.split("/")[0]);
            if (ref.path.startsWith("organizations/")) {
                organizationsDeletedAt = deleteFilesCalls.length;
            }
        });

        await purgeOrganizationData("org1");

        // 기관 문서를 지우는 시점에는 Storage 삭제가 이미 끝나 있어야 한다
        expect(organizationsDeletedAt).toBe(1);
    });

    it("지울 파일이 없으면 deleteFiles 를 부르지 않는다", async () => {
        storageFiles = [];
        const results = await purgeOrganizationData("org1");

        expect(mockBucket.deleteFiles).not.toHaveBeenCalled();
        expect(results).toContainEqual({ collection: "storage", deleted: 0 });
    });

    // 버킷 조회조차 안 되는 환경(일부 에뮬레이터 구성)에서 기관 삭제 전체가 막히면 안 된다.
    it("버킷 조회가 실패해도 나머지 삭제는 계속한다", async () => {
        getFilesShouldThrow = true;
        const results = await purgeOrganizationData("org1");

        expect(results).toContainEqual({ collection: "storage", deleted: 0 });
        expect(recursiveDeletes[recursiveDeletes.length - 1]).toBe("organizations");
    });

    it("users 를 기관 문서보다 먼저 지운다 (규칙상 접근 불가 상태를 만들지 않기 위해)", async () => {
        await purgeOrganizationData("org1");
        const all = [...deletedCollections, ...recursiveDeletes];
        expect(all.indexOf("users")).toBeLessThan(all.lastIndexOf("organizations"));
    });

    it("summarizePurge 는 총 건수와 컬렉션별 내역을 요약한다", () => {
        const summary = summarizePurge([
            { collection: "activityRecords", deleted: 3 },
            { collection: "groups", deleted: 0 },
            { collection: "organizations", deleted: 1 },
        ]);
        expect(summary).toContain("총 4건");
        expect(summary).toContain("activityRecords 3");
        expect(summary).not.toContain("groups");
    });
});
