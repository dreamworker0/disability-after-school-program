/**
 * reconcileRevokedAccess — '퇴사·비활성으로 표시됐는데 계정이 살아 있는' 사용자를 매일 잠그는 백스톱.
 *
 * 고정하는 보장:
 *  - disabled·resigned 사용자만 대조한다 (on_leave 휴직은 로그인 가능 상태라 제외)
 *  - 살아 있는 계정은 회수하고 WARNING 으로 uid 를 남긴다 (정상이 아니므로 운영자가 봐야 한다)
 *  - 한 계정의 실패가 나머지 회수를 막지 않는다 — 실패 건은 ERROR(→ Sentry·Discord)
 *  - 스케줄러는 throw 하지 않는다
 */
const mockWhere = jest.fn();
const mockGet = jest.fn();
jest.mock("firebase-admin/firestore", () => ({
    getFirestore: () => ({
        collection: () => ({
            where: (...a: unknown[]) => {
                mockWhere(...a);
                return { get: () => mockGet() };
            },
        }),
    }),
}));
const mockEnsure = jest.fn();
jest.mock("../utils/authRevocation", () => ({ ensureAccessRevoked: (uid: string) => mockEnsure(uid) }));
const mockLog = jest.fn();
jest.mock("../utils/helpers", () => ({ log: (...a: unknown[]) => mockLog(...a) }));

import { runReconcileRevokedAccess } from "../scheduler/reconcileRevokedAccess";

const userDoc = (id: string, status: string) => ({ id, get: (f: string) => (f === "status" ? status : undefined) });
const snapOf = (docs: ReturnType<typeof userDoc>[]) => ({ empty: docs.length === 0, size: docs.length, docs });

describe("runReconcileRevokedAccess", () => {
    beforeEach(() => jest.clearAllMocks());

    it("disabled·resigned 사용자만 조회한다 (휴직 제외)", async () => {
        mockGet.mockResolvedValue(snapOf([]));
        await runReconcileRevokedAccess();
        expect(mockWhere).toHaveBeenCalledWith("status", "in", ["disabled", "resigned"]);
        expect(mockEnsure).not.toHaveBeenCalled();
    });

    it("살아 있는 계정을 회수하고 uid 를 WARNING 으로 남긴다", async () => {
        mockGet.mockResolvedValue(snapOf([userDoc("resigned-1", "resigned"), userDoc("disabled-1", "disabled")]));
        mockEnsure.mockImplementation(async (uid: string) => (uid === "resigned-1" ? "revoked" : "already-revoked"));

        await runReconcileRevokedAccess();

        expect(mockEnsure).toHaveBeenCalledWith("resigned-1");
        expect(mockEnsure).toHaveBeenCalledWith("disabled-1");
        expect(mockLog).toHaveBeenCalledWith("WARNING", "reconcileRevokedAccess", expect.stringContaining("회수"),
            expect.objectContaining({ uid: "resigned-1", status: "resigned" }));
    });

    it("한 계정이 실패해도 나머지는 회수하고, 실패는 ERROR 로 알린다", async () => {
        mockGet.mockResolvedValue(snapOf([userDoc("bad", "resigned"), userDoc("good", "resigned")]));
        mockEnsure.mockImplementation(async (uid: string) => {
            if (uid === "bad") throw new Error("auth/internal-error");
            return "revoked";
        });

        await runReconcileRevokedAccess();

        expect(mockEnsure).toHaveBeenCalledWith("good");
        expect(mockLog).toHaveBeenCalledWith("ERROR", "reconcileRevokedAccess", expect.any(String),
            expect.objectContaining({ uid: "bad" }));
    });

    it("조회 자체가 실패해도 throw 하지 않고 ERROR 로 남긴다", async () => {
        mockGet.mockRejectedValue(new Error("DEADLINE_EXCEEDED"));
        await expect(runReconcileRevokedAccess()).resolves.toBeUndefined();
        expect(mockLog).toHaveBeenCalledWith("ERROR", "reconcileRevokedAccess", "대조 실패", expect.any(Object));
    });
});
