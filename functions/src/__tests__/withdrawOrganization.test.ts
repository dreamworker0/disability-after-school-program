/**
 * withdrawOrganization — 기관 자진 탈퇴 단위 테스트.
 *
 * Firestore·토큰 회수를 목킹해 에뮬레이터 없이 CI(`npm test`)에서 실행된다.
 *
 * 고정하는 보장:
 *  - 기관 ID 를 입력받지 않고 호출자 문서에서 도출한다 — 다른 기관을 탈퇴시킬 수 없다
 *  - admin 만, 승인된 기관만 탈퇴할 수 있다
 *  - 소속 직원 문서 삭제 + 기관 withdrawn·deletedAt(30일 후 영구삭제 기준) 기록이 한 batch 로 커밋된다
 *  - 토큰 회수는 커밋 **이후**에만 — 커밋 실패 시 활성 기관 구성원을 잠그지 않는다
 */

// ── 목킹: 메모리 Firestore ─────────────────────────────────────────────
type Doc = Record<string, unknown>;
const store = new Map<string, Doc>();
let failCommit = false;

function docRef(col: string, id: string) {
    const k = `${col}/${id}`;
    return { _k: k, id, get: async () => ({ exists: store.has(k), id, data: () => store.get(k) }) };
}

jest.mock("firebase-admin/firestore", () => ({
    getFirestore: () => ({
        collection: (col: string) => ({
            doc: (id: string) => docRef(col, id),
            where: (field: string, _op: string, value: unknown) => ({
                get: async () => {
                    const docs = [...store.entries()]
                        .filter(([k, d]) => k.startsWith(`${col}/`) && d[field] === value)
                        .map(([k, d]) => ({ id: k.split("/")[1], ref: docRef(col, k.split("/")[1]), data: () => d }));
                    return { docs, size: docs.length };
                },
            }),
        }),
        batch: () => {
            const ops: Array<() => void> = [];
            return {
                delete: (ref: { _k: string }) => { ops.push(() => store.delete(ref._k)); },
                update: (ref: { _k: string }, patch: Doc) => {
                    ops.push(() => store.set(ref._k, { ...(store.get(ref._k) ?? {}), ...patch }));
                },
                commit: async () => {
                    if (failCommit) throw new Error("firestore unavailable");
                    ops.forEach(op => op());
                },
            };
        },
    }),
    FieldValue: { serverTimestamp: () => "SERVER_TS" },
}));

const mockRevoke = jest.fn();
jest.mock("../utils/authRevocation", () => ({ revokeManyUserAccess: (...a: unknown[]) => mockRevoke(...a) }));
const mockAssertActive = jest.fn();
jest.mock("../utils/callerGuard", () => ({ assertCallerActive: (...a: unknown[]) => mockAssertActive(...a) }));

import fft from "firebase-functions-test";
import { withdrawOrganization } from "../api/withdrawOrganization";

const testEnv = fft({ projectId: "demo-vehicle-log" });
const wrapped = testEnv.wrap(withdrawOrganization);

const call = (data: Doc = { reason: "비용", reasonDetail: "예산 부족" }, uid = "admin-a") =>
    wrapped({ data, auth: { uid, token: {} } } as never);

function seed() {
    store.set("organizations/org-a", { name: "A기관", status: "approved" });
    store.set("organizations/org-b", { name: "B기관", status: "approved" });
    store.set("users/admin-a", { role: "admin", organizationId: "org-a" });
    store.set("users/emp-a1", { role: "employee", organizationId: "org-a" });
    store.set("users/emp-a2", { role: "employee", organizationId: "org-a" });
    store.set("users/admin-b", { role: "admin", organizationId: "org-b" });
}

describe("withdrawOrganization", () => {
    afterAll(() => testEnv.cleanup());
    beforeEach(() => {
        store.clear();
        failCommit = false;
        jest.clearAllMocks();
        mockRevoke.mockResolvedValue(undefined);
        mockAssertActive.mockResolvedValue(undefined);
        jest.spyOn(console, "log").mockImplementation(() => undefined);
        jest.spyOn(console, "error").mockImplementation(() => undefined);
        seed();
    });

    describe("2026-12 보안 점검", () => {
        it("비활성화된 관리자(남은 토큰)는 탈퇴시킬 수 없다 — 문서를 지우지 않는다", async () => {
            const { HttpsError } = jest.requireActual("firebase-functions/v2/https");
            mockAssertActive.mockRejectedValue(new HttpsError("permission-denied", "비활성화된 계정은 이 작업을 할 수 없습니다."));

            await expect(call()).rejects.toMatchObject({ code: "permission-denied" });
            expect(store.get("organizations/org-a")?.status).toBe("approved");
            expect(store.has("users/emp-a1")).toBe(true);
            expect(mockRevoke).not.toHaveBeenCalled();
        });

        it("같은 기관 소속 superAdmin 은 지우지도 권한을 회수하지도 않고 소속만 비운다", async () => {
            store.set("users/sa-1", { role: "superAdmin", organizationId: "org-a" });

            await call();

            expect(store.get("users/sa-1")).toMatchObject({ role: "superAdmin", organizationId: null });
            expect(mockRevoke.mock.calls[0][0]).not.toContain("sa-1");
            expect(store.has("users/emp-a1")).toBe(false);
        });
    });

    describe("권한·입력", () => {
        it("로그인하지 않으면 거부한다", async () => {
            await expect(wrapped({ data: { reason: "비용" } } as never)).rejects.toMatchObject({ code: "unauthenticated" });
        });

        it("탈퇴 사유가 없으면 거부한다", async () => {
            await expect(call({})).rejects.toMatchObject({ code: "invalid-argument" });
            expect(store.get("organizations/org-a")?.status).toBe("approved");
        });

        it("직원(employee)은 기관을 탈퇴시킬 수 없다", async () => {
            await expect(call(undefined, "emp-a1")).rejects.toMatchObject({ code: "permission-denied" });
            expect(store.get("organizations/org-a")?.status).toBe("approved");
        });

        it("소속 기관이 없는 계정은 거부한다", async () => {
            store.set("users/orphan", { role: "admin" });
            await expect(call(undefined, "orphan")).rejects.toMatchObject({ code: "permission-denied" });
        });

        it("요청에 다른 기관 ID 를 넣어도 무시하고 호출자 기관만 탈퇴한다", async () => {
            const result = await call({ reason: "비용", orgId: "org-b", organizationId: "org-b" });

            expect(result).toEqual({ success: true, orgId: "org-a" });
            expect(store.get("organizations/org-b")?.status).toBe("approved");
            expect(store.has("users/admin-b")).toBe(true);
        });

        it.each(["pending", "withdrawn", "deleted"])("승인되지 않은(%s) 기관은 탈퇴할 수 없다", async (status) => {
            store.set("organizations/org-a", { status });
            await expect(call()).rejects.toMatchObject({ code: "failed-precondition" });
            expect(mockRevoke).not.toHaveBeenCalled();
        });

        it("기관 문서가 없으면 not-found", async () => {
            store.delete("organizations/org-a");
            await expect(call()).rejects.toMatchObject({ code: "not-found" });
        });
    });

    describe("탈퇴 처리", () => {
        it("소속 직원 문서를 모두 삭제하고 기관을 withdrawn 으로 기록한다 — 다른 기관은 그대로", async () => {
            await call();

            expect(store.has("users/admin-a")).toBe(false);
            expect(store.has("users/emp-a1")).toBe(false);
            expect(store.has("users/emp-a2")).toBe(false);
            expect(store.has("users/admin-b")).toBe(true);
            expect(store.get("organizations/org-a")).toMatchObject({
                status: "withdrawn",
                withdrawnAt: "SERVER_TS",
                deletedAt: "SERVER_TS", // autoPurgeOrgs 30일 후 영구삭제 기준
                withdrawalReason: "비용",
                withdrawalReasonDetail: "예산 부족",
                withdrawnBy: "admin-a",
            });
        });

        it("상세 사유는 1000자로 자른다", async () => {
            await call({ reason: "기타", reasonDetail: "가".repeat(1500) });
            expect((store.get("organizations/org-a")?.withdrawalReasonDetail as string).length).toBe(1000);
        });

        it("커밋 후 소속 구성원 전원의 토큰을 회수한다", async () => {
            await call();
            expect(mockRevoke).toHaveBeenCalledTimes(1);
            expect([...mockRevoke.mock.calls[0][0]].sort()).toEqual(["admin-a", "emp-a1", "emp-a2"]);
        });

        it("커밋이 실패하면 토큰을 회수하지 않는다 (활성 기관 구성원을 잠그지 않음)", async () => {
            failCommit = true;

            await expect(call()).rejects.toMatchObject({ code: "internal" });
            expect(mockRevoke).not.toHaveBeenCalled();
            expect(store.get("organizations/org-a")?.status).toBe("approved");
            expect(store.has("users/emp-a1")).toBe(true);
        });

        // 현재 동작 고정: 탈퇴는 이미 커밋됐는데 토큰 회수가 실패하면 클라이언트는 오류를 받는다.
        // (재시도 시 "승인된 기관만 탈퇴할 수 있습니다" — 탈퇴 자체는 완료된 상태)
        it("커밋 후 토큰 회수가 실패하면 internal 을 돌려주지만 탈퇴는 확정돼 있다 (현재 동작)", async () => {
            mockRevoke.mockRejectedValue(new Error("auth unavailable"));

            await expect(call()).rejects.toMatchObject({ code: "internal" });
            expect(store.get("organizations/org-a")?.status).toBe("withdrawn");
        });
    });
});
