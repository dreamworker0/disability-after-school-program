/**
 * confirmPayment — 토스페이먼츠 결제 승인 단위 테스트.
 *
 * Firestore 를 메모리 저장소로 목킹해 에뮬레이터 없이 CI(`npm test`)에서 실행된다.
 * (레이트리밋 배선은 paymentRateLimit.test.ts 가 담당)
 *
 * 검증 포인트:
 *  - 주문 대조: 본인 주문·확정 금액 일치·만료 여부 — 위반 시 토스 API 를 호출하지 않는다
 *  - 중복 승인 방지: PAID 는 멱등 성공(토스 재호출 없음), PROCESSING 은 거부
 *  - 토스 호출 실패/승인 거부 시 주문을 PENDING 으로 되돌려 재시도를 허용
 *  - 승인 성공 시 payments 저장 + 주문 PAID 확정(일시 장애 재시도), 시크릿 후행 개행 제거
 *  - 멈춘 PROCESSING 복구: 오래된 PROCESSING 은 토스 주문 조회로 PAID 확정 또는 PENDING 복귀
 */
import { HttpsError } from "firebase-functions/v2/https";

// ── 목킹: 메모리 Firestore ─────────────────────────────────────────────
type Doc = Record<string, unknown>;
const store = new Map<string, Doc>();
const key = (col: string, id: string) => `${col}/${id}`;
/** 남은 batch.commit 실패 횟수 (Infinity 면 계속 실패) */
let batchFailuresLeft = 0;

function docRef(col: string, id: string) {
    const k = key(col, id);
    return {
        _k: k,
        get: async () => ({ exists: store.has(k), data: () => store.get(k) }),
        update: async (patch: Doc) => {
            store.set(k, { ...(store.get(k) ?? {}), ...patch });
        },
    };
}

jest.mock("firebase-admin/firestore", () => ({
    getFirestore: () => ({
        collection: (col: string) => ({ doc: (id: string) => docRef(col, id) }),
        runTransaction: async <T>(fn: (tx: unknown) => Promise<T>) => {
            const pending: Array<() => void> = [];
            const tx = {
                get: (ref: ReturnType<typeof docRef>) => ref.get(),
                update: (ref: ReturnType<typeof docRef>, patch: Doc) => {
                    pending.push(() => store.set(ref._k, { ...(store.get(ref._k) ?? {}), ...patch }));
                },
            };
            const result = await fn(tx);
            pending.forEach(apply => apply()); // 트랜잭션이 throw 하면 쓰기는 반영되지 않는다
            return result;
        },
        batch: () => {
            const ops: Array<() => void> = [];
            return {
                set: (ref: ReturnType<typeof docRef>, data: Doc) => { ops.push(() => store.set(ref._k, data)); },
                update: (ref: ReturnType<typeof docRef>, patch: Doc) => {
                    ops.push(() => store.set(ref._k, { ...(store.get(ref._k) ?? {}), ...patch }));
                },
                commit: async () => {
                    if (batchFailuresLeft > 0) {
                        batchFailuresLeft--;
                        throw new Error("firestore unavailable");
                    }
                    ops.forEach(op => op());
                },
            };
        },
    }),
    FieldValue: { serverTimestamp: () => "SERVER_TS" },
}));

jest.mock("../utils/rateLimit", () => ({ checkRateLimitByUid: jest.fn().mockResolvedValue(undefined) }));
// Secret Manager 에 후행 개행이 섞여 들어간 상황을 재현
jest.mock("firebase-functions/params", () => ({ defineSecret: () => ({ value: () => "test_sk_123\n" }) }));
jest.mock("../utils/helpers", () => ({ log: jest.fn() }));
const mockCaptureError = jest.fn();
jest.mock("../utils/sentry", () => ({ captureError: (...args: unknown[]) => mockCaptureError(...args) }));

import fft from "firebase-functions-test";
import { confirmPayment } from "../api/confirmPayment";

const testEnv = fft({ projectId: "demo-vehicle-log" });
const wrapped = testEnv.wrap(confirmPayment);

const auth = { uid: "admin-1", token: { role: "admin", orgId: "org-1" } as any };
const ORDER_ID = "order_abc";
const AMOUNT = 30000;
const mockFetch = jest.fn();

function seedOrder(patch: Doc = {}) {
    store.set(key("orders", ORDER_ID), {
        uid: "admin-1",
        amount: AMOUNT,
        status: "PENDING",
        expiresAt: Date.now() + 10 * 60 * 1000,
        ...patch,
    });
}
const order = () => store.get(key("orders", ORDER_ID));
const call = (data: Doc = { paymentKey: "pk_1", orderId: ORDER_ID, amount: AMOUNT }) => wrapped({ data, auth });

const tossPayment = (patch: Doc = {}) => ({
    paymentKey: "pk_1",
    orderId: ORDER_ID,
    totalAmount: AMOUNT,
    method: "카드",
    status: "DONE",
    requestedAt: "2026-09-26T10:00:00+09:00",
    approvedAt: "2026-09-26T10:00:05+09:00",
    ...patch,
});
const tossResponse = (status: number, body: Doc) => ({ ok: status < 400, status, json: async () => body });

function tossOk() {
    mockFetch.mockResolvedValue(tossResponse(200, tossPayment()));
}
/** 복구 경로 판정을 받도록 오래된 PROCESSING 주문을 만든다 */
const seedStaleProcessing = () => seedOrder({ status: "PROCESSING", processingAt: Date.now() - 61_000 });

describe("confirmPayment", () => {
    beforeAll(() => { global.fetch = mockFetch as unknown as typeof fetch; });
    afterAll(() => testEnv.cleanup());
    beforeEach(() => {
        store.clear();
        mockFetch.mockReset();
        mockCaptureError.mockReset();
        batchFailuresLeft = 0;
    });

    describe("입력·인증 검증", () => {
        it("인증이 없으면 거부한다", async () => {
            await expect(wrapped({ data: { paymentKey: "pk", orderId: ORDER_ID, amount: AMOUNT } }))
                .rejects.toThrow("인증이 필요합니다.");
        });

        it.each([
            [{ orderId: ORDER_ID, amount: AMOUNT }],
            [{ paymentKey: "pk", amount: AMOUNT }],
            [{ paymentKey: "pk", orderId: ORDER_ID }],
        ])("필수 파라미터가 빠지면 invalid-argument (%o)", async (data) => {
            await expect(call(data)).rejects.toMatchObject({ code: "invalid-argument" });
        });

        it.each([[-100], ["30000"]])("amount 가 양수 숫자가 아니면 거부한다 (%p)", async (amount) => {
            await expect(call({ paymentKey: "pk", orderId: ORDER_ID, amount }))
                .rejects.toMatchObject({ code: "invalid-argument" });
        });
    });

    describe("주문 대조 — 위반 시 토스 API 를 호출하지 않는다", () => {
        it("주문이 없으면 not-found", async () => {
            await expect(call()).rejects.toMatchObject({ code: "not-found" });
            expect(mockFetch).not.toHaveBeenCalled();
        });

        it("다른 사람의 주문이면 permission-denied", async () => {
            seedOrder({ uid: "someone-else" });
            await expect(call()).rejects.toMatchObject({ code: "permission-denied" });
            expect(mockFetch).not.toHaveBeenCalled();
            expect(order()?.status).toBe("PENDING");
        });

        it("클라이언트 금액이 확정 금액과 다르면 failed-precondition (위변조 방어)", async () => {
            seedOrder();
            await expect(call({ paymentKey: "pk_1", orderId: ORDER_ID, amount: 100 }))
                .rejects.toMatchObject({ code: "failed-precondition" });
            expect(mockFetch).not.toHaveBeenCalled();
            expect(order()?.status).toBe("PENDING");
        });

        it("만료된 PENDING 주문은 deadline-exceeded", async () => {
            seedOrder({ expiresAt: Date.now() - 1 });
            await expect(call()).rejects.toMatchObject({ code: "deadline-exceeded" });
            expect(mockFetch).not.toHaveBeenCalled();
        });
    });

    describe("중복 승인 방지", () => {
        it("이미 PAID 인 주문은 토스 재호출 없이 저장된 결제 내역으로 멱등 성공한다", async () => {
            seedOrder({ status: "PAID", expiresAt: Date.now() - 1 }); // PAID 는 만료와 무관
            store.set(key("payments", ORDER_ID), {
                paymentKey: "pk_saved", totalAmount: AMOUNT, method: "카드", status: "DONE",
            });

            const result = await call();

            expect(mockFetch).not.toHaveBeenCalled();
            expect(result).toEqual({
                success: true,
                payment: { paymentKey: "pk_saved", orderId: ORDER_ID, totalAmount: AMOUNT, method: "카드", status: "DONE" },
            });
        });

        it("다른 요청이 처리 중(최근 PROCESSING)이면 aborted — 토스를 조회하지 않는다", async () => {
            seedOrder({ status: "PROCESSING", processingAt: Date.now() - 5_000 });
            await expect(call()).rejects.toMatchObject({ code: "aborted", message: expect.stringContaining("처리 중") });
            expect(mockFetch).not.toHaveBeenCalled();
        });

        it("PENDING 을 선점할 때 processingAt 을 기록한다", async () => {
            seedOrder();
            tossOk();
            const before = Date.now();
            batchFailuresLeft = Infinity; // PAID 로 넘어가지 않게 해 선점 상태를 관찰
            await call();
            expect(order()?.status).toBe("PROCESSING");
            expect(order()?.processingAt).toBeGreaterThanOrEqual(before);
        });
    });

    describe("토스 승인 호출", () => {
        it("성공하면 결제 내역을 저장하고 주문을 PAID 로 확정한다", async () => {
            seedOrder();
            tossOk();

            const result = await call();

            expect(result).toMatchObject({ success: true, payment: { orderId: ORDER_ID, totalAmount: AMOUNT, status: "DONE" } });
            expect(order()).toMatchObject({ status: "PAID", paidAt: "SERVER_TS" });
            expect(store.get(key("payments", ORDER_ID))).toMatchObject({
                paymentKey: "pk_1", totalAmount: AMOUNT, uid: "admin-1", createdAt: "SERVER_TS",
            });
        });

        it("시크릿 후행 개행을 제거해 Basic 인증 헤더를 만든다", async () => {
            seedOrder();
            tossOk();

            await call();

            const [url, init] = mockFetch.mock.calls[0];
            expect(url).toBe("https://api.tosspayments.com/v1/payments/confirm");
            const expected = `Basic ${Buffer.from("test_sk_123:").toString("base64")}`;
            expect(init.headers.Authorization).toBe(expected);
            expect(JSON.parse(init.body)).toEqual({ paymentKey: "pk_1", orderId: ORDER_ID, amount: AMOUNT });
        });

        it("토스 서버 연결 실패 시 주문을 PENDING 으로 되돌려 재시도를 허용한다", async () => {
            seedOrder();
            mockFetch.mockRejectedValue(new Error("ECONNRESET"));

            await expect(call()).rejects.toMatchObject({ code: "unavailable" });
            expect(order()?.status).toBe("PENDING");
        });

        it("토스가 승인을 거부하면 PENDING 으로 되돌리고 토스 메시지를 전달한다", async () => {
            seedOrder();
            mockFetch.mockResolvedValue({
                ok: false,
                status: 400,
                json: async () => ({ code: "REJECT_CARD_COMPANY", message: "카드사에서 거절했습니다." }),
            });

            const err = await call().catch((e: HttpsError) => e);
            expect(err).toMatchObject({ code: "aborted", message: "카드사에서 거절했습니다." });
            expect(order()?.status).toBe("PENDING");
            expect(store.has(key("payments", ORDER_ID))).toBe(false);
        });

        it("저장이 일시적으로 실패하면 재시도해 PAID 로 확정한다", async () => {
            seedOrder();
            tossOk();
            batchFailuresLeft = 2;

            await call();

            expect(order()?.status).toBe("PAID");
            expect(store.has(key("payments", ORDER_ID))).toBe(true);
            expect(mockCaptureError).not.toHaveBeenCalled();
        });

        it("저장이 끝내 실패해도 성공으로 응답하고 운영자에게 알린다 — 주문은 PROCESSING 에 남는다", async () => {
            seedOrder();
            tossOk();
            batchFailuresLeft = Infinity;

            const result = await call();

            expect(result).toMatchObject({ success: true });
            expect(order()?.status).toBe("PROCESSING");
            expect(store.has(key("payments", ORDER_ID))).toBe(false);
            expect(mockCaptureError).toHaveBeenCalledTimes(1);
            expect(mockCaptureError.mock.calls[0][1]).toMatchObject({ fn: "confirmPayment", orderId: ORDER_ID });
        });
    });

    describe("멈춘 PROCESSING 복구", () => {
        it("토스에 승인 완료 결제가 있으면 결제 내역을 저장하고 PAID 로 확정한다 — 승인 API 는 다시 부르지 않는다", async () => {
            seedStaleProcessing();
            mockFetch.mockResolvedValue(tossResponse(200, tossPayment()));

            const result = await call();

            expect(result).toMatchObject({ success: true, payment: { orderId: ORDER_ID, totalAmount: AMOUNT, status: "DONE" } });
            expect(mockFetch).toHaveBeenCalledTimes(1);
            const [url, init] = mockFetch.mock.calls[0];
            expect(url).toBe(`https://api.tosspayments.com/v1/payments/orders/${ORDER_ID}`);
            expect(init.method).toBeUndefined(); // GET 조회
            expect(init.headers.Authorization).toBe(`Basic ${Buffer.from("test_sk_123:").toString("base64")}`);
            expect(order()?.status).toBe("PAID");
            expect(store.get(key("payments", ORDER_ID))).toMatchObject({ paymentKey: "pk_1", uid: "admin-1" });
        });

        it("processingAt 이 없는 PROCESSING(필드 도입 전 멈춘 주문)도 복구 대상이다", async () => {
            seedOrder({ status: "PROCESSING" });
            mockFetch.mockResolvedValue(tossResponse(200, tossPayment()));

            await call();

            expect(order()?.status).toBe("PAID");
        });

        it("만료된 주문이라도 승인 완료가 확인되면 복구한다 (이미 결제된 돈)", async () => {
            seedOrder({ status: "PROCESSING", processingAt: Date.now() - 61_000, expiresAt: Date.now() - 1 });
            mockFetch.mockResolvedValue(tossResponse(200, tossPayment()));

            await call();

            expect(order()?.status).toBe("PAID");
        });

        it("저장 실패로 멈췄던 주문이 성공 화면 재요청 시 복구된다 (전체 흐름)", async () => {
            seedOrder();
            tossOk();
            batchFailuresLeft = Infinity;
            await call();
            expect(order()?.status).toBe("PROCESSING");

            // 60초가 지난 뒤 같은 파라미터로 재요청 (결제 성공 화면 새로고침)
            store.set(key("orders", ORDER_ID), { ...order(), processingAt: Date.now() - 61_000 });
            batchFailuresLeft = 0;
            mockFetch.mockReset();
            mockFetch.mockResolvedValue(tossResponse(200, tossPayment()));

            const result = await call();

            expect(result).toMatchObject({ success: true });
            expect(order()?.status).toBe("PAID");
            expect(store.has(key("payments", ORDER_ID))).toBe(true);
        });

        it("토스에 결제가 없으면(404) PENDING 으로 되돌리고 재시도를 안내한다", async () => {
            seedStaleProcessing();
            mockFetch.mockResolvedValue(tossResponse(404, { code: "NOT_FOUND_PAYMENT", message: "존재하지 않는 결제" }));

            await expect(call()).rejects.toMatchObject({ code: "aborted", message: expect.stringContaining("다시 시도") });
            expect(order()?.status).toBe("PENDING");
            expect(store.has(key("payments", ORDER_ID))).toBe(false);
        });

        it("토스 결제가 승인 완료가 아니면(예: 취소) PENDING 으로 되돌린다", async () => {
            seedStaleProcessing();
            mockFetch.mockResolvedValue(tossResponse(200, tossPayment({ status: "CANCELED" })));

            await expect(call()).rejects.toMatchObject({ code: "aborted" });
            expect(order()?.status).toBe("PENDING");
        });

        it("승인 금액이 확정 금액과 다르면 자동 처리하지 않고 운영자에게 알린다", async () => {
            seedStaleProcessing();
            mockFetch.mockResolvedValue(tossResponse(200, tossPayment({ totalAmount: 99999 })));

            await expect(call()).rejects.toMatchObject({ code: "failed-precondition" });
            expect(order()?.status).toBe("PROCESSING");
            expect(store.has(key("payments", ORDER_ID))).toBe(false);
            expect(mockCaptureError).toHaveBeenCalledTimes(1);
        });

        it("토스 조회가 서버 오류면 PROCESSING 을 유지하고 unavailable", async () => {
            seedStaleProcessing();
            mockFetch.mockResolvedValue(tossResponse(500, { code: "FAILED_INTERNAL_SYSTEM_PROCESSING" }));

            await expect(call()).rejects.toMatchObject({ code: "unavailable" });
            expect(order()?.status).toBe("PROCESSING");
        });

        it("토스 조회 연결이 실패하면 PROCESSING 을 유지하고 unavailable", async () => {
            seedStaleProcessing();
            mockFetch.mockRejectedValue(new Error("ETIMEDOUT"));

            await expect(call()).rejects.toMatchObject({ code: "unavailable" });
            expect(order()?.status).toBe("PROCESSING");
        });

        it("복구를 시작하면 processingAt 을 갱신해 동시 복구를 막는다", async () => {
            seedStaleProcessing();
            mockFetch.mockRejectedValue(new Error("ETIMEDOUT"));
            const before = Date.now();

            await call().catch(() => undefined);
            expect(order()?.processingAt).toBeGreaterThanOrEqual(before);

            // 바로 이어진 요청은 진행 중으로 보고 토스를 다시 조회하지 않는다
            mockFetch.mockReset();
            await expect(call()).rejects.toMatchObject({ code: "aborted", message: expect.stringContaining("처리 중") });
            expect(mockFetch).not.toHaveBeenCalled();
        });
    });
});
