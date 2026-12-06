/**
 * disableUser — 권한 상승 경계 단위 테스트.
 *
 * `disableUser` 는 대상의 Custom Claims 를 지우고 refresh token 을 폐기하고 Auth 계정을
 * disable 한다. 즉 **접근 권한을 실제로 회수하는 함수**다. 그래서 "누가 누구에게 이걸 쓸 수
 * 있는가" 가 보안 경계다. 두 가지가 비어 있었다:
 *   ① 대상이 superAdmin 인지 검사하지 않았다 — `addSuperAdmin`(src/lib/firestore/superAdmin.ts)
 *      이 기존 기관 멤버를 **제자리 승격**하므로 superAdmin 도 보통 organizationId 를 가진다.
 *      같은 기관 admin 이 그 superAdmin 의 계정을 잠글 수 있었다.
 *   ② 교차 기관 검사가 `caller.organizationId !== target.organizationId` 뿐이라, 양쪽이 모두
 *      undefined/null(익명화된 사용자) 이면 통과했다.
 * 형제 `reactivateUser.ts` 는 두 가드를 이미 갖고 있고, 이 파일이 `disableUser` 쪽을 고정한다.
 *
 * `disableUser.emulator.test.ts` 는 CI 에서 돌지 않으므로(npm test 가 emulator 를 제외한다)
 * 실제 핸들러를 직접 부르는 이 테스트가 관문이다.
 */
type CallHandler = (request: unknown) => Promise<{ success: boolean }>;

const mockUserGet = jest.fn();
const mockUserUpdate = jest.fn();
const mockRevokeUserAccess = jest.fn();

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
        collection: () => ({
            doc: (id: string) => ({
                get: () => mockUserGet(id),
                update: (data: unknown) => mockUserUpdate(id, data),
            }),
        }),
    }),
    FieldValue: { serverTimestamp: () => "SERVER_TS" },
}));

jest.mock("../utils/authRevocation", () => ({
    revokeUserAccess: (...args: unknown[]) => mockRevokeUserAccess(...args),
}));

import { disableUser } from "../api/disableUser";

const call = disableUser as unknown as CallHandler;

const CALLER = "caller-uid";
const TARGET = "target-uid";

/** users 문서 조회를 uid → 문서 데이터 맵으로 세팅한다. */
function seedUsers(docs: Record<string, Record<string, unknown> | null>) {
    mockUserGet.mockImplementation(async (id: string) => {
        const data = docs[id];
        return { exists: data !== null && data !== undefined, data: () => data ?? undefined };
    });
}

function request(uid = CALLER, target = TARGET) {
    return { auth: { uid, token: {} }, data: { uid: target } };
}

/** HttpsError 의 code 를 뽑는다. */
async function codeOf(promise: Promise<unknown>): Promise<string> {
    try {
        await promise;
        return "NO_ERROR";
    } catch (err) {
        return (err as { code?: string }).code ?? "UNKNOWN";
    }
}

beforeEach(() => {
    jest.clearAllMocks();
    mockRevokeUserAccess.mockResolvedValue(undefined);
    mockUserUpdate.mockResolvedValue(undefined);
});

describe("disableUser — 권한 경계", () => {
    it("같은 기관 admin 은 employee 를 비활성화할 수 있다 (정상 경로)", async () => {
        seedUsers({
            [CALLER]: { role: "admin", organizationId: "org-A" },
            [TARGET]: { role: "employee", organizationId: "org-A" },
        });

        const res = await call(request());

        expect(res.success).toBe(true);
        expect(mockRevokeUserAccess).toHaveBeenCalledWith(TARGET, { disable: true });
        expect(mockUserUpdate).toHaveBeenCalledWith(
            TARGET,
            expect.objectContaining({ status: "disabled" }),
        );
    });

    it("기관 admin 은 같은 기관 superAdmin 을 비활성화할 수 없다 (권한 상승 차단)", async () => {
        seedUsers({
            [CALLER]: { role: "admin", organizationId: "org-A" },
            // addSuperAdmin 이 기관 멤버를 제자리 승격하므로 organizationId 가 남아 있다.
            [TARGET]: { role: "superAdmin", organizationId: "org-A" },
        });

        expect(await codeOf(call(request()))).toBe("permission-denied");
        // 접근 회수는 시도조차 되지 않아야 한다 — 회수는 되돌리기가 비싸다.
        expect(mockRevokeUserAccess).not.toHaveBeenCalled();
        expect(mockUserUpdate).not.toHaveBeenCalled();
    });

    it("superAdmin 은 다른 superAdmin 을 비활성화할 수 있다 (플랫폼 경로는 유지)", async () => {
        seedUsers({
            [CALLER]: { role: "superAdmin", organizationId: "org-A" },
            [TARGET]: { role: "superAdmin", organizationId: "org-A" },
        });

        const res = await call(request());

        expect(res.success).toBe(true);
    });

    it("호출자 organizationId 가 없으면 admin 경로가 막힌다 (빈 값끼리 비교 통과 차단)", async () => {
        // 익명화된 사용자는 organizationId 가 null 이다. 예전 `caller !== target` 비교는
        // 양쪽이 모두 없으면 통과해 기관 격리가 뚫렸다.
        seedUsers({
            [CALLER]: { role: "admin", organizationId: null },
            [TARGET]: { role: "employee", organizationId: null },
        });

        expect(await codeOf(call(request()))).toBe("permission-denied");
        expect(mockRevokeUserAccess).not.toHaveBeenCalled();
    });

    it("교차 기관 비활성화는 차단된다", async () => {
        seedUsers({
            [CALLER]: { role: "admin", organizationId: "org-A" },
            [TARGET]: { role: "employee", organizationId: "org-B" },
        });

        expect(await codeOf(call(request()))).toBe("permission-denied");
    });

    it("employee 는 호출할 수 없다", async () => {
        seedUsers({
            [CALLER]: { role: "employee", organizationId: "org-A" },
            [TARGET]: { role: "employee", organizationId: "org-A" },
        });

        expect(await codeOf(call(request()))).toBe("permission-denied");
    });

    it("자기 자신은 비활성화할 수 없다", async () => {
        seedUsers({ [CALLER]: { role: "admin", organizationId: "org-A" } });

        expect(await codeOf(call(request(CALLER, CALLER)))).toBe("failed-precondition");
    });

    it("비로그인 호출은 거부된다", async () => {
        expect(await codeOf(call({ data: { uid: TARGET } }))).toBe("unauthenticated");
    });
});
