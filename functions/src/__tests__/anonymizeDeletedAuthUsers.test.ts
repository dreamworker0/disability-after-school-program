/**
 * anonymizeDeletedAuthUsers — Auth 계정이 지워진 사용자의 문서를 매일 익명화하는 스케줄러.
 * (1세대 onUserDelete 트리거를 대체 — Node 24 이전)
 *
 * 고정하는 보장:
 *  - 이미 익명화된(deletedAt 있음) 문서는 대조하지 않는다
 *  - Auth 에 없는 uid 만 익명화한다
 *  - Auth 대조는 100개씩 나눠 한다 (getUsers 한도)
 *  - Auth 에 없는 계정이 비정상적으로 많으면 아무것도 바꾸지 않고 ERROR 로 멈춘다
 *  - 한 건의 실패가 나머지를 막지 않는다 — 실패는 ERROR
 *  - 스케줄러는 throw 하지 않는다
 */
const mockUsersGet = jest.fn();
jest.mock("firebase-admin/firestore", () => ({
    getFirestore: () => ({ collection: () => ({ get: () => mockUsersGet() }) }),
}));
const mockGetUsers = jest.fn();
jest.mock("firebase-admin/auth", () => ({ getAuth: () => ({ getUsers: (ids: unknown) => mockGetUsers(ids) }) }));
const mockAnonymize = jest.fn();
jest.mock("../utils/anonymizeDeletedUser", () => ({ anonymizeDeletedUser: (uid: string) => mockAnonymize(uid) }));
const mockLog = jest.fn();
jest.mock("../utils/helpers", () => ({ log: (...a: unknown[]) => mockLog(...a) }));

import { runAnonymizeDeletedAuthUsers } from "../scheduler/anonymizeDeletedAuthUsers";

const userDoc = (id: string, deletedAt?: unknown) => ({ id, get: (f: string) => (f === "deletedAt" ? deletedAt : undefined) });
const snapOf = (docs: ReturnType<typeof userDoc>[]) => ({ size: docs.length, docs });
/** existing 에 없는 uid 를 notFound 로 돌려주는 getUsers 흉내. */
const authWith = (existing: string[]) => async (ids: { uid: string }[]) => ({
    users: ids.filter((id) => existing.includes(id.uid)).map((id) => ({ uid: id.uid })),
    notFound: ids.filter((id) => !existing.includes(id.uid)),
});

describe("runAnonymizeDeletedAuthUsers", () => {
    beforeEach(() => {
        jest.clearAllMocks();
        mockAnonymize.mockResolvedValue("anonymized");
    });

    it("Auth 에 없는 uid 만 익명화하고, 이미 익명화된 문서는 대조하지 않는다", async () => {
        mockUsersGet.mockResolvedValue(snapOf([
            userDoc("alive-1"), userDoc("alive-2"), userDoc("alive-3"), userDoc("gone"), userDoc("done", { seconds: 1 }),
        ]));
        mockGetUsers.mockImplementation(authWith(["alive-1", "alive-2", "alive-3"]));

        await runAnonymizeDeletedAuthUsers();

        expect(mockGetUsers).toHaveBeenCalledWith([{ uid: "alive-1" }, { uid: "alive-2" }, { uid: "alive-3" }, { uid: "gone" }]);
        expect(mockAnonymize).toHaveBeenCalledTimes(1);
        expect(mockAnonymize).toHaveBeenCalledWith("gone");
    });

    it("Auth 대조를 100개씩 나눠 한다", async () => {
        const uids = Array.from({ length: 250 }, (_, i) => `u${i}`);
        mockUsersGet.mockResolvedValue(snapOf(uids.map((id) => userDoc(id))));
        mockGetUsers.mockImplementation(authWith(uids));

        await runAnonymizeDeletedAuthUsers();

        expect(mockGetUsers.mock.calls.map((c) => (c[0] as unknown[]).length)).toEqual([100, 100, 50]);
        expect(mockAnonymize).not.toHaveBeenCalled();
    });

    it("Auth 에 없는 계정이 절반을 넘고 10건을 넘으면 아무것도 바꾸지 않고 ERROR 로 멈춘다", async () => {
        const uids = Array.from({ length: 20 }, (_, i) => `u${i}`);
        mockUsersGet.mockResolvedValue(snapOf(uids.map((id) => userDoc(id))));
        mockGetUsers.mockImplementation(authWith(uids.slice(0, 5))); // 15건이 Auth 에 없음

        await runAnonymizeDeletedAuthUsers();

        expect(mockAnonymize).not.toHaveBeenCalled();
        expect(mockLog).toHaveBeenCalledWith("ERROR", "anonymizeDeletedAuthUsers", expect.stringContaining("멈췄다"),
            { candidates: 20, missing: 15 });
    });

    it("대상이 적으면 절반을 넘어도 익명화한다 (10건 이하)", async () => {
        mockUsersGet.mockResolvedValue(snapOf([userDoc("alive"), userDoc("gone-1"), userDoc("gone-2")]));
        mockGetUsers.mockImplementation(authWith(["alive"]));

        await runAnonymizeDeletedAuthUsers();

        expect(mockAnonymize).toHaveBeenCalledWith("gone-1");
        expect(mockAnonymize).toHaveBeenCalledWith("gone-2");
    });

    it("한 건이 실패해도 나머지는 익명화하고, 실패는 ERROR 로 알린다", async () => {
        mockUsersGet.mockResolvedValue(snapOf([userDoc("alive"), userDoc("bad"), userDoc("good")]));
        mockGetUsers.mockImplementation(authWith(["alive"]));
        mockAnonymize.mockImplementation(async (uid: string) => {
            if (uid === "bad") throw new Error("DEADLINE_EXCEEDED");
            return "anonymized";
        });

        await runAnonymizeDeletedAuthUsers();

        expect(mockAnonymize).toHaveBeenCalledWith("good");
        expect(mockLog).toHaveBeenCalledWith("ERROR", "anonymizeDeletedAuthUsers", "익명화 실패",
            expect.objectContaining({ uid: "bad" }));
    });

    it("조회 자체가 실패해도 throw 하지 않고 ERROR 로 남긴다", async () => {
        mockUsersGet.mockRejectedValue(new Error("DEADLINE_EXCEEDED"));
        await expect(runAnonymizeDeletedAuthUsers()).resolves.toBeUndefined();
        expect(mockLog).toHaveBeenCalledWith("ERROR", "anonymizeDeletedAuthUsers", "대조 실패", expect.any(Object));
    });
});
