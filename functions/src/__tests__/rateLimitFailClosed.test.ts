/**
 * rateLimit — fail-closed 옵션 · 전역 상한 · 클라이언트 IP 추출.
 *
 * 기본 동작은 fail-open(저장소 장애 시 통과)이고 그것은 의도된 선택이다. 하지만 **호출 1건이
 * 곧 외부 API 비용**인 엔드포인트(submitOrgApplication 등)에서는 리밋이 꺼진
 * 창이 곧 비용 남용 창이므로 거부를 택한다. 이 파일이 두 동작의 경계를 고정한다.
 *
 * 전역 상한은 **키를 갈아 끼울 수 있는 비인증 엔드포인트**의 최종 방어선이다
 * (`submitOrgApplication` 의 이메일 키는 공격자가 정하는 값이다).
 */
const mockRunTransaction = jest.fn();
const mockTxGet = jest.fn();
const mockTxSet = jest.fn();
const mockDoc = jest.fn();

jest.mock("firebase-admin/firestore", () => ({
    getFirestore: () => ({
        collection: () => ({ doc: (id: string) => mockDoc(id) }),
        runTransaction: (cb: (tx: unknown) => Promise<unknown>) => mockRunTransaction(cb),
    }),
    FieldValue: {
        increment: (n: number) => ({ _increment: n }),
        serverTimestamp: () => ({ _serverTimestamp: true }),
    },
}));

jest.mock("firebase-functions/https", () => ({
    HttpsError: class HttpsError extends Error {
        code: string;
        constructor(code: string, message: string) {
            super(message);
            this.code = code;
            this.name = "HttpsError";
        }
    },
}));

jest.mock("../utils/helpers", () => ({ log: jest.fn() }));

import { checkGlobalRateLimit, checkRateLimitByIp, checkRateLimitByUid, clientIpOf } from "../utils/rateLimit";

/** 현재 카운트가 `count` 인 상태로 트랜잭션을 실제로 실행한다. */
function seedCount(count: number) {
    mockRunTransaction.mockImplementation(async (cb: (tx: unknown) => Promise<unknown>) => {
        mockTxGet.mockResolvedValue({ exists: count > 0, data: () => ({ count }) });
        return cb({ get: mockTxGet, set: mockTxSet });
    });
}

/** Firestore 접근이 실패하는 상태. */
function seedStoreFailure(message = "DEADLINE_EXCEEDED") {
    mockRunTransaction.mockRejectedValue(new Error(message));
}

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
    mockDoc.mockImplementation((id: string) => ({ id }));
});

describe("checkRateLimitByUid — 기본(fail-open)", () => {
    it("한도 이내면 통과하고 카운트를 올린다", async () => {
        seedCount(1);
        await expect(checkRateLimitByUid("fn", "u1", 3, 60)).resolves.toBeUndefined();
        expect(mockTxSet).toHaveBeenCalled();
    });

    it("한도에 닿으면 resource-exhausted 로 거부하고 카운트를 올리지 않는다", async () => {
        seedCount(3);
        expect(await codeOf(checkRateLimitByUid("fn", "u1", 3, 60))).toBe("resource-exhausted");
        expect(mockTxSet).not.toHaveBeenCalled();
    });

    it("Firestore 장애 시 통과한다 (의도된 fail-open — 저장소 장애가 기능 중단이 되지 않게)", async () => {
        seedStoreFailure();
        await expect(checkRateLimitByUid("fn", "u1", 3, 60)).resolves.toBeUndefined();
    });

    it("윈도우 키가 문서 ID 에 들어간다 (윈도우가 지나면 새 카운터)", async () => {
        seedCount(0);
        await checkRateLimitByUid("fn", "u1", 3, 60);
        expect(mockDoc).toHaveBeenCalledWith(expect.stringMatching(/^fn:u1:\d+$/));
    });
});

describe("checkRateLimitByUid — failClosed", () => {
    it("Firestore 장애 시 unavailable 로 거부한다", async () => {
        seedStoreFailure();
        expect(await codeOf(checkRateLimitByUid("askAI", "u1", 5, 60, { failClosed: true })))
            .toBe("unavailable");
    });

    it("정상 경로에서는 fail-open 과 동일하게 통과한다", async () => {
        seedCount(0);
        await expect(checkRateLimitByUid("askAI", "u1", 5, 60, { failClosed: true }))
            .resolves.toBeUndefined();
    });

    it("한도 초과는 failClosed 여부와 무관하게 resource-exhausted 다", async () => {
        seedCount(5);
        expect(await codeOf(checkRateLimitByUid("askAI", "u1", 5, 60, { failClosed: true })))
            .toBe("resource-exhausted");
    });
});

describe("checkGlobalRateLimit", () => {
    it("호출자와 무관한 전역 문서 하나로 센다", async () => {
        seedCount(0);
        await checkGlobalRateLimit("submitOrgApplication", 200, 86400);
        expect(mockDoc).toHaveBeenCalledWith(
            expect.stringMatching(/^submitOrgApplication:__global__:\d+$/),
        );
    });

    it("전역 상한을 넘으면 거부한다 (키를 갈아 끼우는 남용의 최종 방어선)", async () => {
        seedCount(200);
        expect(await codeOf(checkGlobalRateLimit("submitOrgApplication", 200, 86400)))
            .toBe("resource-exhausted");
        expect(mockTxSet).not.toHaveBeenCalled();
    });

    it("failClosed 면 Firestore 장애 시 거부한다", async () => {
        seedStoreFailure();
        expect(await codeOf(checkGlobalRateLimit("submitOrgApplication", 200, 86400, { failClosed: true })))
            .toBe("unavailable");
    });

    it("기본은 fail-open 이다", async () => {
        seedStoreFailure();
        await expect(checkGlobalRateLimit("submitOrgApplication", 200, 86400)).resolves.toBeUndefined();
    });
});

describe("checkRateLimitByIp — 기존 동작 유지", () => {
    it("한도 이내면 false", async () => {
        seedCount(1);
        expect(await checkRateLimitByIp("holidayProxy", "1.2.3.4", 10, 3600)).toBe(false);
    });

    it("한도 초과면 true", async () => {
        seedCount(10);
        expect(await checkRateLimitByIp("holidayProxy", "1.2.3.4", 10, 3600)).toBe(true);
    });

    it("Firestore 장애 시 false (fail-open)", async () => {
        seedStoreFailure();
        expect(await checkRateLimitByIp("holidayProxy", "1.2.3.4", 10, 3600)).toBe(false);
    });

    it("IP 의 점·콜론을 문서 ID 안전 문자로 치환한다", async () => {
        seedCount(0);
        await checkRateLimitByIp("holidayProxy", "2001:db8::1", 10, 3600);
        expect(mockDoc).toHaveBeenCalledWith(expect.stringMatching(/^holidayProxy:2001_db8__1:\d+$/));
    });
});

describe("clientIpOf", () => {
    it("x-forwarded-for 의 첫 항목을 쓴다 (뒤쪽은 우리 인프라가 붙인 것)", () => {
        expect(clientIpOf({ headers: { "x-forwarded-for": "203.0.113.9, 10.0.0.1, 10.0.0.2" } }))
            .toBe("203.0.113.9");
    });

    it("헤더가 배열로 와도 처리한다", () => {
        expect(clientIpOf({ headers: { "x-forwarded-for": ["203.0.113.9", "198.51.100.1"] } }))
            .toBe("203.0.113.9");
    });

    it("헤더가 없으면 req.ip 로 폴백한다", () => {
        expect(clientIpOf({ headers: {}, ip: "203.0.113.9" })).toBe("203.0.113.9");
    });

    it("IPv6 를 그대로 돌려준다", () => {
        expect(clientIpOf({ headers: { "x-forwarded-for": "2001:db8::1" } })).toBe("2001:db8::1");
    });

    it("IP 모양이 아닌 값은 'unknown' 으로 접는다", () => {
        // Firestore 문서 ID 에 '/' 가 들어가면 경로가 되어 버린다. 문자를 걸러 잔재를
        // 남기면 서로 다른 입력이 같은 키로 뭉쳐 카운트가 뒤섞이므로 통째로 접는다.
        for (const v of ["1.2.3.4/../../evil", "  ", "not-an-ip", "1.2.3", "<script>"]) {
            expect(clientIpOf({ headers: { "x-forwarded-for": v } })).toBe("unknown");
        }
    });

    it("알 수 없으면 'unknown' — 이 경우에도 카운터는 동작한다", () => {
        expect(clientIpOf(undefined)).toBe("unknown");
        expect(clientIpOf({})).toBe("unknown");
    });

    it("비정상적으로 긴 값은 45자로 자른 뒤 모양 검사에서 탈락한다", () => {
        expect(clientIpOf({ headers: { "x-forwarded-for": "1".repeat(300) } })).toBe("unknown");
        // 45자 이내의 정상 IPv6 은 통과한다(최대 39자).
        expect(clientIpOf({ headers: { "x-forwarded-for": "2001:0db8:85a3:0000:0000:8a2e:0370:7334" } }))
            .toBe("2001:0db8:85a3:0000:0000:8a2e:0370:7334");
    });
});
