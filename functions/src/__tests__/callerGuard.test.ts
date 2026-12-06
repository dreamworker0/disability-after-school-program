/**
 * assertCallerActive — 파괴적 콜러블의 호출자 유효성 검사.
 *
 * 비활성화된 관리자도 이미 받아 둔 ID 토큰은 최대 1시간 살아 있고, 이 콜러블들은 권한을 users
 * 문서의 role 로 본다(비활성화해도 'admin' 그대로). 그래서 status 와 토큰 폐기 시각을 함께 본다.
 */
import { HttpsError } from "firebase-functions/v2/https";

let authUser: { disabled?: boolean; tokensValidAfterTime?: string } | Error = {};
jest.mock("firebase-admin/auth", () => ({
    getAuth: () => ({
        getUser: async () => {
            if (authUser instanceof Error) throw authUser;
            return authUser;
        },
    }),
}));

import { assertCallerActive } from "../utils/callerGuard";

const SIGNED_IN_AT = Date.UTC(2026, 9, 3, 1, 0, 0); // ms
const auth = { uid: "admin-1", token: { auth_time: SIGNED_IN_AT / 1000 } };

beforeEach(() => {
    authUser = { disabled: false, tokensValidAfterTime: new Date(SIGNED_IN_AT - 60_000).toUTCString() };
});

describe("assertCallerActive", () => {
    it("활성 계정·폐기 이후 발급 토큰이면 통과", async () => {
        await expect(assertCallerActive(auth, { status: "active" })).resolves.toBeUndefined();
    });

    it.each(["disabled", "resigned"])("users 문서 status=%s 면 거부", async (status) => {
        await expect(assertCallerActive(auth, { status })).rejects.toMatchObject({ code: "permission-denied" });
    });

    it("refresh token 폐기 **이전에** 로그인한 토큰이면 거부 (해고 직후의 남은 토큰)", async () => {
        authUser = { disabled: false, tokensValidAfterTime: new Date(SIGNED_IN_AT + 60_000).toUTCString() };
        await expect(assertCallerActive(auth, { status: "active" })).rejects.toMatchObject({ code: "unauthenticated" });
    });

    it("Auth 계정이 disable 상태면 거부", async () => {
        authUser = { disabled: true };
        await expect(assertCallerActive(auth, {})).rejects.toMatchObject({ code: "permission-denied" });
    });

    it("계정 조회에 실패하면 거부 (확인할 수 없으면 파괴적 작업을 허용하지 않는다)", async () => {
        authUser = new Error("auth/user-not-found");
        await expect(assertCallerActive(auth, {})).rejects.toBeInstanceOf(HttpsError);
    });

    it("tokensValidAfterTime 이 없으면 status 만으로 판정", async () => {
        authUser = { disabled: false };
        await expect(assertCallerActive(auth, undefined)).resolves.toBeUndefined();
    });
});
