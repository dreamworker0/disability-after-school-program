/**
 * ensureAccessRevoked 단위 테스트.
 *
 * 회수의 정본은 users.status 지만, 실제 차단은 Auth 쪽에서 일어난다. 이 함수는 그 둘이
 * 어긋난 상태 — "차단됐다고 표시됐는데 계정은 살아 있음" — 를 발견해 메우는 지점이다.
 * 그 상태는 화면상 정상으로 보이기 때문에 사람이 눈치채지 못한다.
 */
const mockGetUser = jest.fn();
const mockSetCustomUserClaims = jest.fn().mockResolvedValue(undefined);
const mockRevokeRefreshTokens = jest.fn().mockResolvedValue(undefined);
const mockUpdateUser = jest.fn().mockResolvedValue(undefined);

jest.mock("firebase-admin/auth", () => ({
    getAuth: () => ({
        getUser: (...args: unknown[]) => mockGetUser(...args),
        setCustomUserClaims: (...args: unknown[]) => mockSetCustomUserClaims(...args),
        revokeRefreshTokens: (...args: unknown[]) => mockRevokeRefreshTokens(...args),
        updateUser: (...args: unknown[]) => mockUpdateUser(...args),
    }),
}));

import { ensureAccessRevoked } from "../utils/authRevocation";
import { isRevokedStatus } from "../utils/customClaims";

function authError(code: string) {
    return Object.assign(new Error(code), { code });
}

describe("isRevokedStatus", () => {
    it("비활성·퇴사는 회수 대상이다", () => {
        expect(isRevokedStatus("disabled")).toBe(true);
        expect(isRevokedStatus("resigned")).toBe(true);
    });

    // 휴직은 로그인 가능 상태다 — 여기 포함되면 휴직자가 앱에서 잠긴다.
    it("휴직·재직은 회수 대상이 아니다", () => {
        expect(isRevokedStatus("on_leave")).toBe(false);
        expect(isRevokedStatus("active")).toBe(false);
        expect(isRevokedStatus(undefined)).toBe(false);
        expect(isRevokedStatus(null)).toBe(false);
    });
});

describe("ensureAccessRevoked", () => {
    beforeEach(() => {
        jest.clearAllMocks();
        mockSetCustomUserClaims.mockResolvedValue(undefined);
        mockRevokeRefreshTokens.mockResolvedValue(undefined);
        mockUpdateUser.mockResolvedValue(undefined);
    });

    // ⭐ 핵심 케이스: 차단됐다고 표시됐는데 계정이 살아 있던 상태를 메운다.
    it("계정이 살아 있으면 claims·토큰·계정을 모두 회수한다", async () => {
        mockGetUser.mockResolvedValue({ disabled: false, customClaims: { role: "employee", orgId: "org-1" } });

        const result = await ensureAccessRevoked("u1");

        expect(result).toBe("revoked");
        expect(mockSetCustomUserClaims).toHaveBeenCalledWith("u1", {});
        expect(mockRevokeRefreshTokens).toHaveBeenCalledWith("u1");
        expect(mockUpdateUser).toHaveBeenCalledWith("u1", { disabled: true });
    });

    // users 문서는 테마·FCM 토큰 등으로 자주 쓰인다. 매 쓰기마다 회수 API 를 부르면 낭비다.
    it("이미 잠긴 계정에는 Auth 쓰기를 하지 않는다", async () => {
        mockGetUser.mockResolvedValue({ disabled: true, customClaims: {} });

        const result = await ensureAccessRevoked("u1");

        expect(result).toBe("already-revoked");
        expect(mockSetCustomUserClaims).not.toHaveBeenCalled();
        expect(mockRevokeRefreshTokens).not.toHaveBeenCalled();
        expect(mockUpdateUser).not.toHaveBeenCalled();
    });

    it("Auth 계정이 없으면 조용히 건너뛴다 (문서만 남은 고아 사용자)", async () => {
        mockGetUser.mockRejectedValue(authError("auth/user-not-found"));

        const result = await ensureAccessRevoked("없는사람");

        expect(result).toBe("no-auth-user");
        expect(mockUpdateUser).not.toHaveBeenCalled();
    });

    it("그 외 Auth 오류는 삼키지 않고 올린다 (호출자가 실패로 집계해야 한다)", async () => {
        mockGetUser.mockRejectedValue(authError("auth/internal-error"));

        await expect(ensureAccessRevoked("u1")).rejects.toThrow("auth/internal-error");
    });
});
