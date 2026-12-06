/**
 * restoreUser — 비활성화된 계정 복원(슈퍼관리자 전용) 단위 테스트.
 *
 * Firestore·Auth 를 목킹해 에뮬레이터 없이 CI(`npm test`)에서 실행된다.
 *
 * 고정하는 보장:
 *  - 호출자 역할은 토큰이 아니라 서버의 users 문서로 판정한다 (superAdmin 만)
 *  - 권한 상승 방지: 이 경로로 복원 가능한 역할은 admin/employee 뿐
 *  - 승인된 기관으로만 복원한다
 *  - 이미 활성(Auth 활성 + 문서 존재)인 계정은 건드리지 않는다
 *  - Auth 재활성 → users 문서 재생성 → Custom Claims 명시 복원
 *  - 내부 예외 문자열을 클라이언트에 노출하지 않는다
 */

type Doc = Record<string, unknown>;
const store = new Map<string, Doc>();

jest.mock("firebase-admin/firestore", () => ({
    getFirestore: () => ({
        collection: (col: string) => ({
            doc: (id: string) => {
                const k = `${col}/${id}`;
                return {
                    get: async () => ({ exists: store.has(k), data: () => store.get(k) }),
                    set: async (data: Doc) => { store.set(k, data); },
                };
            },
        }),
    }),
    FieldValue: { serverTimestamp: () => "SERVER_TS" },
}));

const mockGetUserByEmail = jest.fn();
const mockUpdateUser = jest.fn();
const mockSetClaims = jest.fn();
jest.mock("firebase-admin/auth", () => ({
    getAuth: () => ({
        getUserByEmail: (...a: unknown[]) => mockGetUserByEmail(...a),
        updateUser: (...a: unknown[]) => mockUpdateUser(...a),
        setCustomUserClaims: (...a: unknown[]) => mockSetClaims(...a),
    }),
}));

import fft from "firebase-functions-test";
import { restoreUser } from "../api/restoreUser";

const testEnv = fft({ projectId: "demo-vehicle-log" });
const wrapped = testEnv.wrap(restoreUser);

const input = (patch: Doc = {}) => ({ email: "kim@example.org", organizationId: "org-a", name: "김직원", role: "employee", ...patch });
// 토큰에 superAdmin 을 넣어도 서버는 users 문서로 판정한다는 점을 보이기 위해 토큰은 일부러 비워 둔다
const call = (data: Doc = input(), uid = "super-1") => wrapped({ data, auth: { uid, token: {} } } as never);

describe("restoreUser", () => {
    afterAll(() => testEnv.cleanup());
    beforeEach(() => {
        store.clear();
        jest.clearAllMocks();
        jest.spyOn(console, "log").mockImplementation(() => undefined);
        jest.spyOn(console, "error").mockImplementation(() => undefined);
        store.set("users/super-1", { role: "superAdmin" });
        store.set("users/admin-x", { role: "admin", organizationId: "org-a" });
        store.set("organizations/org-a", { status: "approved" });
        mockGetUserByEmail.mockResolvedValue({ uid: "u-kim", disabled: true, displayName: "Kim" });
        mockUpdateUser.mockResolvedValue(undefined);
        mockSetClaims.mockResolvedValue(undefined);
    });

    describe("권한·입력", () => {
        it("로그인하지 않으면 거부한다", async () => {
            await expect(wrapped({ data: input() } as never)).rejects.toMatchObject({ code: "unauthenticated" });
        });

        it.each([["email"], ["organizationId"]])("%s 가 없으면 거부한다", async (field) => {
            await expect(call(input({ [field]: "" }))).rejects.toMatchObject({ code: "invalid-argument" });
        });

        it("superAdmin 역할로는 복원할 수 없다 (권한 상승 방지)", async () => {
            await expect(call(input({ role: "superAdmin" }))).rejects.toMatchObject({ code: "invalid-argument" });
            expect(mockUpdateUser).not.toHaveBeenCalled();
        });

        it("기관 관리자는 복원할 수 없다 — 서버 문서 기준 superAdmin 만", async () => {
            await expect(call(input(), "admin-x")).rejects.toMatchObject({ code: "permission-denied" });
            expect(mockGetUserByEmail).not.toHaveBeenCalled();
        });

        it.each([["없는 기관", null], ["승인 대기 기관", "pending"], ["탈퇴한 기관", "withdrawn"]])(
            "%s으로는 복원할 수 없다",
            async (_label, status) => {
                if (status) store.set("organizations/org-a", { status });
                else store.delete("organizations/org-a");
                await expect(call()).rejects.toMatchObject({ code: "not-found" });
                expect(mockUpdateUser).not.toHaveBeenCalled();
            },
        );

        it("Auth 계정이 없으면 not-found", async () => {
            mockGetUserByEmail.mockRejectedValue({ code: "auth/user-not-found" });
            await expect(call()).rejects.toMatchObject({ code: "not-found", message: expect.stringContaining("Auth 계정") });
        });

        it("이미 활성 상태(Auth 활성 + 문서 존재)면 아무것도 바꾸지 않는다", async () => {
            mockGetUserByEmail.mockResolvedValue({ uid: "u-kim", disabled: false });
            store.set("users/u-kim", { role: "admin", organizationId: "org-other" });

            await expect(call()).rejects.toMatchObject({ code: "already-exists" });
            expect(store.get("users/u-kim")).toEqual({ role: "admin", organizationId: "org-other" });
            expect(mockSetClaims).not.toHaveBeenCalled();
        });
    });

    describe("복원", () => {
        it("비활성 계정을 재활성하고 문서·Custom Claims 를 복원한다", async () => {
            const result = await call();

            expect(mockUpdateUser).toHaveBeenCalledWith("u-kim", { disabled: false });
            expect(store.get("users/u-kim")).toEqual({
                name: "김직원", email: "kim@example.org", organizationId: "org-a", role: "employee",
                restoredAt: "SERVER_TS", createdAt: "SERVER_TS",
            });
            expect(mockSetClaims).toHaveBeenCalledWith("u-kim", { role: "employee", orgId: "org-a" });
            expect(result).toEqual({ success: true, uid: "u-kim", name: "김직원", email: "kim@example.org" });
        });

        it("Auth 는 활성인데 문서만 없는 계정은 재활성 없이 문서만 재생성한다", async () => {
            mockGetUserByEmail.mockResolvedValue({ uid: "u-kim", disabled: false });

            await call(input({ role: "admin" }));

            expect(mockUpdateUser).not.toHaveBeenCalled();
            expect(store.get("users/u-kim")?.role).toBe("admin");
            expect(mockSetClaims).toHaveBeenCalledWith("u-kim", { role: "admin", orgId: "org-a" });
        });

        it("역할을 주지 않으면 employee 로 복원한다 (권한은 가장 낮게)", async () => {
            await call(input({ role: undefined }));
            expect(store.get("users/u-kim")?.role).toBe("employee");
            expect(mockSetClaims).toHaveBeenCalledWith("u-kim", { role: "employee", orgId: "org-a" });
        });

        it("이름이 없으면 Auth 표시 이름, 그것도 없으면 이메일 앞부분을 쓴다", async () => {
            await call(input({ name: undefined }));
            expect(store.get("users/u-kim")?.name).toBe("Kim");

            store.delete("users/u-kim");
            mockGetUserByEmail.mockResolvedValue({ uid: "u-kim", disabled: true });
            await call(input({ name: undefined }));
            expect(store.get("users/u-kim")?.name).toBe("kim");
        });
    });

    describe("오류", () => {
        it("Auth 내부 오류는 internal 로 감싸고 원문을 노출하지 않는다", async () => {
            mockUpdateUser.mockRejectedValue(new Error("INTERNAL: quota project xyz-123 exceeded"));

            const err = await call().catch((e: Error) => e);

            expect(err).toMatchObject({ code: "internal" });
            expect(err.message).not.toContain("xyz-123");
        });

        it("로그에 이메일을 남기지 않는다", async () => {
            const logSpy = jest.spyOn(console, "log");
            await call();
            for (const args of logSpy.mock.calls) expect(args.join(" ")).not.toContain("kim@example.org");
        });
    });
});
