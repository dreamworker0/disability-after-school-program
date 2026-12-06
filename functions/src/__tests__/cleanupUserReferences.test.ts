/**
 * cleanupUserReferences 트리거의 정리 로직 단위 테스트.
 * (트리거 배선 자체는 에뮬레이터 영역, 여기서는 어떤 업데이트가 만들어지는지를 본다)
 */
const updates: { path: string; data: Record<string, unknown> }[] = [];

const makeDoc = (path: string, data: Record<string, unknown>) => ({
    id: path.split("/")[1],
    ref: { path },
    data: () => data,
});

/** 컬렉션별로 테스트가 채워 넣는 조회 결과 */
const queryResults: Record<string, ReturnType<typeof makeDoc>[]> = {};
let orgDoc: { exists: boolean; data: () => Record<string, unknown> } = {
    exists: true,
    data: () => ({ status: "approved" }),
};

const makeQuery = (collectionName: string) => {
    const q = {
        where: jest.fn(() => q),
        get: jest.fn(async () => {
            const docs = queryResults[collectionName] ?? [];
            return { docs, empty: docs.length === 0, size: docs.length };
        }),
    };
    return q;
};

const mockDb = {
    collection: jest.fn((name: string) => {
        if (name === "organizations") {
            return { doc: jest.fn(() => ({ get: jest.fn(async () => orgDoc) })) };
        }
        return makeQuery(name);
    }),
    bulkWriter: jest.fn(() => ({
        update: (ref: { path: string }, data: Record<string, unknown>) => {
            updates.push({ path: ref.path, data });
            return Promise.resolve();
        },
        close: jest.fn().mockResolvedValue(undefined),
    })),
};

jest.mock("firebase-admin/firestore", () => ({
    getFirestore: () => mockDb,
    FieldValue: { arrayRemove: (v: string) => ({ __arrayRemove: v }) },
}));

// 트리거 래퍼는 핸들러를 그대로 돌려주도록 대체한다.
let handler: (event: unknown) => Promise<void>;
jest.mock("firebase-functions/firestore", () => ({
    onDocumentDeleted: (_opts: unknown, fn: (event: unknown) => Promise<void>) => {
        handler = fn;
        return fn;
    },
}));

import "../triggers/cleanupUserReferences";

const runTrigger = (uid: string, data: Record<string, unknown>) =>
    handler({ params: { uid }, data: { data: () => data } });

const leavingUser = { organizationId: "org1", role: "employee", name: "김담당" };

describe("cleanupUserReferences", () => {
    beforeEach(() => {
        updates.length = 0;
        for (const k of Object.keys(queryResults)) delete queryResults[k];
        orgDoc = { exists: true, data: () => ({ status: "approved" }) };
        jest.clearAllMocks();
    });

    it("반별 매칭의 담당자 목록에서 uid 를 제거한다", async () => {
        queryResults.classMatchings = [
            makeDoc("classMatchings/m1", { staffIds: ["u1", "u2"], staffId: "u1", group: "A반" }),
        ];

        await runTrigger("u1", leavingUser);

        const m1 = updates.find((u) => u.path === "classMatchings/m1");
        expect(m1?.data.staffIds).toEqual(["u2"]);
        // 대표 담당자였다면 남은 담당자로 승계
        expect(m1?.data.staffId).toBe("u2");
        // 담당자가 남아 있으므로 이름을 덮어쓰지 않는다
        expect(m1?.data.staffNameOverride).toBeUndefined();
    });

    it("담당자가 아무도 남지 않으면 떠난 직원 이름을 표기명으로 남긴다", async () => {
        queryResults.classMatchings = [
            makeDoc("classMatchings/m2", { staffIds: ["u1"], staffId: "u1", group: "B반" }),
        ];

        await runTrigger("u1", leavingUser);

        const m2 = updates.find((u) => u.path === "classMatchings/m2");
        expect(m2?.data.staffIds).toEqual([]);
        expect(m2?.data.staffId).toBe("");
        // 월간활동보고서 담당 제공인력 칸이 빈칸이 되지 않도록 이름을 보존
        expect(m2?.data.staffNameOverride).toBe("김담당");
    });

    it("이미 표기명이 있으면 덮어쓰지 않는다", async () => {
        queryResults.classMatchings = [
            makeDoc("classMatchings/m3", { staffIds: ["u1"], staffId: "u1", staffNameOverride: "기존표기" }),
        ];

        await runTrigger("u1", leavingUser);

        expect(updates.find((u) => u.path === "classMatchings/m3")?.data.staffNameOverride).toBeUndefined();
    });

    it("이용자의 담당 직원 목록에서도 uid 를 제거한다", async () => {
        queryResults.beneficiaries = [makeDoc("beneficiaries/b1", { assignedStaffUids: ["u1"] })];

        await runTrigger("u1", leavingUser);

        expect(updates.find((u) => u.path === "beneficiaries/b1")?.data.assignedStaffUids)
            .toEqual({ __arrayRemove: "u1" });
    });

    it("기관이 정리 중이면(삭제/탈퇴) 아무것도 하지 않는다", async () => {
        orgDoc = { exists: true, data: () => ({ status: "deleted" }) };
        queryResults.classMatchings = [makeDoc("classMatchings/m4", { staffIds: ["u1"] })];

        await runTrigger("u1", leavingUser);

        expect(updates).toHaveLength(0);
    });

    it("기관 소속이 아니었으면 조회조차 하지 않는다", async () => {
        await runTrigger("u1", { role: "employee", name: "무소속" });
        expect(mockDb.collection).not.toHaveBeenCalled();
    });
});
