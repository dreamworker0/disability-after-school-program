/**
 * regenerateInviteCode 단위 테스트.
 *
 * 이 함수의 존재 이유는 **초대코드 값을 클라이언트가 정하지 못하게 하는 것**이다
 * (초대코드 스쿼팅 차단 — api/regenerateInviteCode.ts 헤더 주석 참고). 그래서 못 박는 것:
 *  1. 클라이언트가 보낸 값이 코드로 쓰이지 않는다 (서버가 CSPRNG 로 생성)
 *  2. 다른 기관의 코드는 재발급할 수 없다 (superAdmin 제외)
 *  3. 이미 쓰이는 코드가 나오면 다시 뽑는다 (충돌 = 오배정이므로)
 *  4. 혼동 문자(O/0, I/1)가 섞이지 않고 길이는 joinOrganization 이 받는 6자다
 *
 * firebase-functions 의 onCall 래퍼 대신 핸들러를 직접 호출한다 —
 * 에뮬레이터 없이 CI(`cd functions && npm test`)에서 돈다.
 */
type CallHandler = (
    request: unknown,
) => Promise<{ inviteCode: string; inviteCodeIssuedAtMs: number }>;

const mockUserGet = jest.fn();
const mockOrgGet = jest.fn();
const mockTxGet = jest.fn();
const mockTxUpdate = jest.fn();
const mockWhere = jest.fn();
const mockRunTransaction = jest.fn();
/** 발급 시각 고정값 (2026-08-23T03:00:00Z) */
const ISSUED_AT_MS = 1787886000000;

// 호출자 유효성(비활성화·토큰 폐기) 검사는 callerGuard.test.ts 가 따로 본다 — 여기서는 통과시킨다.
jest.mock("../utils/callerGuard", () => ({ assertCallerActive: jest.fn().mockResolvedValue(undefined) }));
jest.mock("firebase-functions/v2/https", () => {
    class HttpsError extends Error {
        code: string;
        constructor(code: string, message: string) {
            super(message);
            this.code = code;
        }
    }
    return {
        HttpsError,
        onCall: (_opts: unknown, handler: CallHandler) => handler,
    };
});

jest.mock("firebase-admin/firestore", () => ({
    getFirestore: () => ({
        collection: (name: string) => ({
            doc: (id: string) => ({
                id,
                // users/{uid}(호출자 권한)와 organizations/{orgId}(대상 기관)를 갈라 놓는다
                get: name === "users" ? mockUserGet : mockOrgGet,
            }),
            where: (...args: unknown[]) => mockWhere(...args),
        }),
        runTransaction: (cb: unknown) => mockRunTransaction(cb),
    }),
    // inviteCodeFields 가 발급 시각을 Timestamp.now() 로 찍는다 — 고정해 단정 가능하게 만든다.
    Timestamp: { now: () => ({ toMillis: () => ISSUED_AT_MS }) },
}));

jest.mock("../utils/rateLimit", () => ({ checkRateLimitByUid: jest.fn() }));
jest.mock("../utils/constants", () => ({
    getRateLimits: jest.fn().mockResolvedValue({ max: 5, windowSec: 3600 }),
}));
jest.mock("../utils/helpers", () => ({ log: jest.fn() }));

import { regenerateInviteCode } from "../api/regenerateInviteCode";
import { HttpsError } from "firebase-functions/v2/https";

const call = regenerateInviteCode as unknown as CallHandler;

function callerDoc(data: Record<string, unknown> | null) {
    return { exists: data !== null, data: () => data ?? undefined };
}

/**
 * 트랜잭션을 실제로 한 번 실행한다.
 *
 * 코드 확보는 트랜잭션 **안에서** 후보를 다시 뽑는다(utils/inviteCode.ts 의
 * allocateInviteCode). 그래서 충돌 재시도는 트랜잭션 재실행이 아니라 tx.get 반복으로 보인다.
 *
 * @param ownersPerAttempt 후보 조회 회차별로 "그 코드를 이미 쓰는 기관 id" 목록.
 *                         마지막 항목이 이후 회차에 계속 적용된다.
 */
function runTx(ownersPerAttempt: string[][] = [[]]) {
    let attempt = 0;
    mockRunTransaction.mockImplementation(async (cb: (tx: unknown) => Promise<unknown>) => {
        mockTxGet.mockImplementation(async () => {
            const owners = ownersPerAttempt[Math.min(attempt, ownersPerAttempt.length - 1)];
            attempt++;
            return { docs: owners.map((id) => ({ id })) };
        });
        return cb({ get: mockTxGet, update: mockTxUpdate });
    });
}

/** 호출자 권한 + 대상 기관 존재를 한 번에 세팅한다. */
function setCaller(data: Record<string, unknown> | null, orgExists = true) {
    mockUserGet.mockResolvedValue(callerDoc(data));
    mockOrgGet.mockResolvedValue({ exists: orgExists, data: () => ({ name: '기관' }) });
}

beforeEach(() => {
    jest.clearAllMocks();
    mockWhere.mockReturnValue({});
});

describe("regenerateInviteCode", () => {
    it("로그인하지 않으면 거부한다", async () => {
        await expect(call({ auth: null, data: {} })).rejects.toBeInstanceOf(HttpsError);
    });

    it("employee 는 재발급할 수 없다", async () => {
        setCaller({ role: "employee", organizationId: "org-1" });

        await expect(
            call({ auth: { uid: "u1" }, data: { orgId: "org-1" } }),
        ).rejects.toMatchObject({ code: "permission-denied" });
        expect(mockRunTransaction).not.toHaveBeenCalled();
    });

    it("다른 기관의 코드는 재발급할 수 없다", async () => {
        setCaller({ role: "admin", organizationId: "org-1" });

        await expect(
            call({ auth: { uid: "u1" }, data: { orgId: "org-2" } }),
        ).rejects.toMatchObject({ code: "permission-denied" });
        expect(mockRunTransaction).not.toHaveBeenCalled();
    });

    it("superAdmin 은 다른 기관도 재발급할 수 있다", async () => {
        setCaller({ role: "superAdmin", organizationId: null });
        runTx();

        const res = await call({ auth: { uid: "sa" }, data: { orgId: "org-2" } });

        expect(res.inviteCode).toHaveLength(6);
    });

    it("클라이언트가 보낸 코드 값은 무시하고 서버가 생성한다", async () => {
        setCaller({ role: "admin", organizationId: "org-1" });
        runTx();

        const res = await call({
            auth: { uid: "u1" },
            // 공격자가 피해 기관 코드를 그대로 밀어 넣으려는 시도
            data: { orgId: "org-1", inviteCode: "VICTIM" },
        });

        expect(res.inviteCode).not.toBe("VICTIM");
        // 코드와 발급 시각이 항상 함께 쓰인다 — 코드만 갱신되면 화면이 옛 발급일을 보여준다.
        expect(mockTxUpdate).toHaveBeenCalledWith(
            expect.anything(),
            { inviteCode: res.inviteCode, inviteCodeIssuedAt: expect.anything() },
        );
    });

    it("발급 시각을 함께 쓰고 그 값을 그대로 돌려준다", async () => {
        setCaller({ role: "admin", organizationId: "org-1" });
        runTx();

        const res = await call({ auth: { uid: "u1" }, data: { orgId: "org-1" } });

        // 클라이언트가 문서를 다시 읽지 않고 화면을 갱신할 수 있어야 한다.
        expect(res.inviteCodeIssuedAtMs).toBe(ISSUED_AT_MS);
    });

    it("혼동 문자(O/0, I/1) 없이 6자를 만든다", async () => {
        setCaller({ role: "admin", organizationId: "org-1" });

        for (let i = 0; i < 30; i++) {
            jest.clearAllMocks();
            setCaller({ role: "admin", organizationId: "org-1" });
            runTx();
            const res = await call({ auth: { uid: "u1" }, data: { orgId: "org-1" } });
            expect(res.inviteCode).toMatch(/^[ABCDEFGHJKLMNPQRSTUVWXYZ2-9]{6}$/);
        }
    });

    it("이미 다른 기관이 쓰는 코드가 나오면 다시 뽑는다", async () => {
        setCaller({ role: "admin", organizationId: "org-1" });
        // 1회차: 다른 기관이 선점 → 2회차: 비어 있음. 재시도는 트랜잭션 안에서 일어난다.
        runTx([["org-9"], []]);

        const res = await call({ auth: { uid: "u1" }, data: { orgId: "org-1" } });

        expect(mockRunTransaction).toHaveBeenCalledTimes(1);
        expect(mockTxGet).toHaveBeenCalledTimes(2);
        // 선점된 코드로는 쓰지 않는다 — 확보된 코드로 한 번만 쓴다.
        expect(mockTxUpdate).toHaveBeenCalledTimes(1);
        expect(mockTxUpdate).toHaveBeenCalledWith(expect.anything(), {
            inviteCode: res.inviteCode,
            inviteCodeIssuedAt: expect.anything(),
        });
    });

    it("자기 기관이 그 코드의 주인인 경우는 충돌이 아니다", async () => {
        setCaller({ role: "admin", organizationId: "org-1" });
        runTx([["org-1"]]);

        await call({ auth: { uid: "u1" }, data: { orgId: "org-1" } });

        expect(mockTxGet).toHaveBeenCalledTimes(1);
        expect(mockTxUpdate).toHaveBeenCalledTimes(1);
    });

    it("후보가 계속 선점돼 있으면 발급하지 않고 실패한다", async () => {
        setCaller({ role: "admin", organizationId: "org-1" });
        runTx([["org-9"]]); // 모든 회차 선점

        await expect(
            call({ auth: { uid: "u1" }, data: { orgId: "org-1" } }),
        ).rejects.toMatchObject({ code: "internal" });
        expect(mockTxUpdate).not.toHaveBeenCalled();
    });

    it("orgId 를 생략하면 호출자 기관을 쓴다", async () => {
        setCaller({ role: "admin", organizationId: "org-1" });
        runTx();

        const res = await call({ auth: { uid: "u1" }, data: {} });

        expect(res.inviteCode).toHaveLength(6);
    });

    it("소속 기관이 없으면 거부한다", async () => {
        setCaller({ role: "admin", organizationId: null });

        await expect(
            call({ auth: { uid: "u1" }, data: {} }),
        ).rejects.toMatchObject({ code: "failed-precondition" });
    });

    it("없는 기관이면 not-found 로 거부한다 (일반 오류로 뭉개지 않는다)", async () => {
        setCaller({ role: "superAdmin", organizationId: null }, false);

        await expect(
            call({ auth: { uid: "sa" }, data: { orgId: "org-gone" } }),
        ).rejects.toMatchObject({ code: "not-found" });
        expect(mockRunTransaction).not.toHaveBeenCalled();
    });
});
