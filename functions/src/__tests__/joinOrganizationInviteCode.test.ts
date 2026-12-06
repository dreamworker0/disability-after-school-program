/**
 * joinOrganization — 초대코드 조회와 사전 등록(preRegistered) 매칭 단위 테스트.
 *
 * ## 왜 이 파일이 필요한가
 *
 * `joinOrganizationRoleElection.test.ts` 는 **admin 자동 선출 경계**만 본다(R14). 나머지 —
 * 초대코드로 기관을 찾는 조회, 익명 계정 차단, 사전 등록 이름 반영과 문서 삭제 — 는
 * `joinOrganization.emulator.test.ts` 에만 있었고 그 파일은 **CI 에서 돌지 않는다**
 * (`functions/package.json` 의 jest 설정이 경로에 `emulator` 가 들어간 파일을 제외한다).
 * 게다가 그 에뮬레이터 파일은 실제 핸들러를 부르지 않고 **로직을 복제한 미러**라,
 * 통과해도 배포되는 코드가 맞다는 근거가 되지 못한다.
 *
 * 여기서는 실제 `joinOrganization` 핸들러를 그대로 부른다. (주간활동 앱 테스트에서 이식 +
 * 같은 코드를 쓰는 승인 기관이 2곳 이상이면 가입을 거부하는 케이스 추가)
 */
type CallHandler = (request: unknown) => Promise<{ success: boolean; orgId: string; orgName: string; role: string }>;

const mockOrgQueryGet = jest.fn();
const mockPreRegGet = jest.fn();
const mockPreRegDelete = jest.fn();
const mockTxGet = jest.fn();
const mockTxSet = jest.fn();
const mockRunTransaction = jest.fn();
const mockSetCustomUserClaims = jest.fn();
const mockCheckRateLimit = jest.fn();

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
        collection: (name: string) => {
            if (name === "organizations") {
                return {
                    // 초대코드 조회: .where().where().limit().get()
                    where: () => ({
                        where: () => ({ limit: () => ({ get: mockOrgQueryGet }) }),
                    }),
                    doc: () => ({
                        collection: () => ({
                            where: () => ({ get: mockPreRegGet }),
                            doc: () => ({ delete: mockPreRegDelete }),
                        }),
                    }),
                };
            }
            // users
            return {
                doc: (id: string) => ({ id }),
                where: (...args: unknown[]) => ({ membersQuery: args }),
            };
        },
        runTransaction: (cb: unknown) => mockRunTransaction(cb),
    }),
}));

jest.mock("firebase-admin/auth", () => ({
    getAuth: () => ({ setCustomUserClaims: mockSetCustomUserClaims }),
}));

jest.mock("../utils/rateLimit", () => ({
    checkRateLimitByUid: (...args: unknown[]) => mockCheckRateLimit(...args),
}));
jest.mock("../utils/constants", () => ({
    getRateLimits: jest.fn().mockResolvedValue({ max: 5, windowSec: 3600 }),
    RATE_LIMITS: { joinOrganization: { max: 5, windowSec: 3600 } },
}));
const mockLog = jest.fn();
jest.mock("../utils/helpers", () => ({ log: (...a: unknown[]) => mockLog(...a) }));
jest.mock("../utils/sentry", () => ({ captureWarning: jest.fn() }));

import { joinOrganization } from "../api/joinOrganization";

const call = joinOrganization as unknown as CallHandler;

const ORG_ID = "org-1";

/** 초대코드 조회가 승인된 기관 1건을 돌려준다. */
function seedApprovedOrg(name = "테스트 복지관") {
    mockOrgQueryGet.mockResolvedValue({
        empty: false,
        docs: [{ id: ORG_ID, data: () => ({ name }) }],
    });
}

/** 사전 등록 문서 (없으면 빈 결과). */
function seedPreRegistered(doc: { id: string; name?: string } | null) {
    mockPreRegGet.mockResolvedValue(
        doc
            ? { empty: false, docs: [{ id: doc.id, data: () => ({ name: doc.name }) }] }
            : { empty: true, docs: [] },
    );
}

/** 트랜잭션을 실제로 실행한다. 기본은 "멤버 있음"(→ employee). */
function seedTransaction(members: Array<Record<string, unknown>> = [{ role: "admin", email: "boss@example.com" }]) {
    mockRunTransaction.mockImplementation(async (cb: (tx: unknown) => Promise<unknown>) => {
        mockTxGet
            .mockResolvedValueOnce({ exists: false, data: () => undefined })
            .mockResolvedValueOnce({
                empty: members.length === 0,
                docs: members.map((m, i) => ({ id: `m${i}`, data: () => m })),
            });
        return cb({ get: mockTxGet, set: mockTxSet });
    });
}

function request(over: { code?: string; email?: string | undefined; name?: string; provider?: string } = {}) {
    return {
        auth: {
            uid: "joiner",
            token: {
                email: over.email === undefined && !("email" in over) ? "joiner@example.com" : over.email,
                name: over.name ?? "구글이름",
                firebase: { sign_in_provider: over.provider ?? "google.com" },
            },
        },
        data: { code: over.code ?? "abc123" },
    };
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
    mockCheckRateLimit.mockResolvedValue(undefined);
    mockPreRegDelete.mockResolvedValue(undefined);
    seedApprovedOrg();
    seedPreRegistered(null);
    seedTransaction();
});

describe("joinOrganization — 초대코드 조회", () => {
    it("승인된 기관을 찾으면 기관 정보를 돌려준다", async () => {
        const res = await call(request());

        expect(res).toMatchObject({ success: true, orgId: ORG_ID, orgName: "테스트 복지관", role: "employee" });
    });

    it("코드는 대문자로 정규화해 조회한다 (소문자 입력도 가입된다)", async () => {
        await expect(call(request({ code: "abc123" }))).resolves.toMatchObject({ success: true });
    });

    it("일치하는 기관이 없으면 not-found 다", async () => {
        mockOrgQueryGet.mockResolvedValue({ empty: true, docs: [] });

        expect(await codeOf(call(request()))).toBe("not-found");
        expect(mockTxSet).not.toHaveBeenCalled();
        expect(mockSetCustomUserClaims).not.toHaveBeenCalled();
    });

    it("6자리가 아닌 코드는 조회조차 하지 않는다 (입력 검증)", async () => {
        expect(await codeOf(call(request({ code: "ABC" })))).toBe("invalid-argument");
        expect(mockOrgQueryGet).not.toHaveBeenCalled();
    });

    it("익명 로그인은 차단된다 (초대코드만으로 가입할 수 없다)", async () => {
        expect(await codeOf(call(request({ provider: "anonymous" })))).toBe("failed-precondition");
        expect(mockOrgQueryGet).not.toHaveBeenCalled();
    });

    it("이메일이 없는 계정도 차단된다", async () => {
        expect(await codeOf(call(request({ email: undefined })))).toBe("failed-precondition");
    });

    it("비로그인 호출은 거부된다", async () => {
        expect(await codeOf(call({ auth: null, data: { code: "ABC123" } }))).toBe("unauthenticated");
    });

    /** 초대코드 브루트포스 1차 방어선. 코드 조회보다 앞에 있어야 의미가 있다. */
    it("Rate Limit 이 걸리면 조회하지 않는다", async () => {
        mockCheckRateLimit.mockRejectedValue(Object.assign(new Error("too many"), { code: "resource-exhausted" }));

        expect(await codeOf(call(request()))).toBe("resource-exhausted");
        expect(mockOrgQueryGet).not.toHaveBeenCalled();
    });

    it("가입이 끝나면 claims 를 즉시 설정한다 (토큰 갱신 대기 없이)", async () => {
        await call(request());

        expect(mockSetCustomUserClaims).toHaveBeenCalledWith("joiner", { role: "employee", orgId: ORG_ID });
    });
});

describe("joinOrganization — 사전 등록(preRegistered) 매칭", () => {
    it("사전 등록된 이름이 구글 표시 이름보다 우선한다", async () => {
        seedPreRegistered({ id: "pre-001", name: "김사전등록" });

        await call(request({ name: "구글이름" }));

        expect(mockTxSet).toHaveBeenCalledWith(
            expect.anything(),
            expect.objectContaining({ name: "김사전등록" }),
        );
    });

    it("사전 등록이 없으면 구글 표시 이름을 쓴다", async () => {
        await call(request({ name: "구글이름" }));

        expect(mockTxSet).toHaveBeenCalledWith(
            expect.anything(),
            expect.objectContaining({ name: "구글이름" }),
        );
    });

    it("매칭된 사전 등록 문서는 가입 후 삭제한다 (재사용 방지)", async () => {
        seedPreRegistered({ id: "pre-001", name: "김사전등록" });

        await call(request());

        expect(mockPreRegDelete).toHaveBeenCalledTimes(1);
    });

    it("사전 등록이 없으면 삭제도 하지 않는다", async () => {
        await call(request());

        expect(mockPreRegDelete).not.toHaveBeenCalled();
    });

    /** 삭제는 부수 효과일 뿐이다 — 실패해도 이미 끝난 가입을 되돌리면 안 된다. */
    it("사전 등록 문서 삭제가 실패해도 가입은 성공으로 끝난다", async () => {
        seedPreRegistered({ id: "pre-001", name: "김사전등록" });
        mockPreRegDelete.mockRejectedValue(new Error("permission denied"));

        await expect(call(request())).resolves.toMatchObject({ success: true });
    });

    it("기존 멤버 문서의 이름이 있으면 그것이 가장 우선한다", async () => {
        seedPreRegistered({ id: "pre-001", name: "김사전등록" });
        seedTransaction([{ role: "admin", email: "joiner@example.com", name: "기존이름" }]);

        await call(request());

        expect(mockTxSet).toHaveBeenCalledWith(
            expect.anything(),
            expect.objectContaining({ name: "기존이름" }),
        );
    });
});

/**
 * 초대코드 가로채기 방어 — 같은 코드를 가진 승인 기관이 2곳 이상이면 어느 쪽이 잡힐지 보장이 없다.
 * 예전엔 limit(1) 로 아무 한 곳에 가입시켜, 피해 기관 직원이 공격자 기관으로 들어갈 수 있었다.
 */
describe("joinOrganization — 중복 초대코드", () => {
    it("같은 코드의 승인 기관이 2곳이면 가입시키지 않고 운영자에게 알린다", async () => {
        mockOrgQueryGet.mockResolvedValue({
            empty: false,
            docs: [
                { id: "victim-org", data: () => ({ name: "피해 기관" }) },
                { id: "attacker-org", data: () => ({ name: "공격자 기관" }) },
            ],
        });

        expect(await codeOf(call(request()))).toBe("failed-precondition");
        expect(mockRunTransaction).not.toHaveBeenCalled();
        expect(mockTxSet).not.toHaveBeenCalled();
        expect(mockSetCustomUserClaims).not.toHaveBeenCalled();
        expect(mockLog).toHaveBeenCalledWith("ERROR", "joinOrganization", expect.any(String),
            expect.objectContaining({ orgIds: "victim-org,attacker-org" }));
    });

    it("승인 기관이 정확히 1곳이면 그대로 가입한다", async () => {
        await expect(call(request())).resolves.toMatchObject({ success: true, orgId: ORG_ID });
    });
});
