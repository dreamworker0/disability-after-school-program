/**
 * 결제 함수(createOrder/confirmPayment)의 레이트리밋 배선 단위 테스트.
 *
 * Firestore·rateLimit 유틸을 목킹해 에뮬레이터 없이 CI(`npm test`)에서 실행된다.
 * (createOrder.emulator.test.ts 는 실제 Firestore가 필요하고, 현재 로컬/CI 에서
 *  uuid ESM 트랜스폼 문제로 실행되지 않으므로 배선 검증은 여기서 담당한다.)
 */
import { HttpsError } from "firebase-functions/v2/https";

// ── 목킹: rateLimit 유틸 ───────────────────────────────────────────────
const mockCheckRateLimitByUid = jest.fn();
jest.mock("../utils/rateLimit", () => ({
    checkRateLimitByUid: (...args: unknown[]) => mockCheckRateLimitByUid(...args),
}));

// ── 목킹: Firestore ────────────────────────────────────────────────────
const mockRunTransaction = jest.fn();
const mockSet = jest.fn().mockResolvedValue(undefined);
const mockCountGet = jest.fn().mockResolvedValue({ data: () => ({ count: 1 }) });
// createOrder 는 전체 수와 비활성(isActive == false) 수를 따로 센다 — 비활성 쪽은 0명으로 둔다
const mockInactiveCountGet = jest.fn().mockResolvedValue({ data: () => ({ count: 0 }) });
type Filter = unknown[];
const mockQuery = (filters: Filter[] = []): Record<string, unknown> => ({
    where: (...args: unknown[]) => mockQuery([...filters, args]),
    count: () => ({ get: () => (filters.some(f => f[0] === "isActive") ? mockInactiveCountGet() : mockCountGet()) }),
});
jest.mock("firebase-admin/firestore", () => ({
    getFirestore: () => ({
        collection: () => ({
            ...mockQuery(),
            doc: () => ({ set: mockSet }),
        }),
        runTransaction: mockRunTransaction,
    }),
    FieldValue: { serverTimestamp: () => ({ _t: true }) },
}));

// ── 목킹: Secret Manager (confirmPayment 모듈 로드 시 defineSecret 호출) ──
jest.mock("firebase-functions/params", () => ({
    defineSecret: () => ({ value: () => "test-secret" }),
}));

// 로그 소음 억제
jest.mock("../utils/helpers", () => ({ log: jest.fn() }));

import fft from "firebase-functions-test";
import { createOrder } from "../api/createOrder";
import { confirmPayment } from "../api/confirmPayment";

const testEnv = fft({ projectId: "demo-vehicle-log" });
const wrappedCreateOrder = testEnv.wrap(createOrder);
const wrappedConfirmPayment = testEnv.wrap(confirmPayment);

const adminAuth = { uid: "admin-1", token: { role: "admin", orgId: "org-1" } as any };

describe("결제 함수 레이트리밋 배선", () => {
    beforeEach(() => {
        jest.clearAllMocks();
        mockCheckRateLimitByUid.mockResolvedValue(undefined);
        mockCountGet.mockResolvedValue({ data: () => ({ count: 1 }) });
    });

    afterAll(() => testEnv.cleanup());

    it("createOrder는 uid 확보 직후 createOrder 한도로 레이트리밋을 검사한다", async () => {
        await wrappedCreateOrder({ data: {}, auth: adminAuth });
        expect(mockCheckRateLimitByUid).toHaveBeenCalledWith("createOrder", "admin-1", 10, 60);
    });

    it("createOrder는 한도 초과 시 이용자 수 조회 전에 중단한다", async () => {
        mockCheckRateLimitByUid.mockRejectedValueOnce(
            new HttpsError("resource-exhausted", "요청이 너무 많습니다.")
        );
        await expect(wrappedCreateOrder({ data: {}, auth: adminAuth })).rejects.toThrow(
            /요청이 너무 많습니다/
        );
        // 레이트리밋이 먼저 차단하므로 결제 금액 산정(count 쿼리)에 도달하지 않는다.
        expect(mockCountGet).not.toHaveBeenCalled();
    });

    it("confirmPayment는 한도 초과 시 트랜잭션(외부 결제 승인) 전에 중단한다", async () => {
        mockCheckRateLimitByUid.mockRejectedValueOnce(
            new HttpsError("resource-exhausted", "요청이 너무 많습니다.")
        );
        await expect(
            wrappedConfirmPayment({
                data: { paymentKey: "pk", orderId: "order_1", amount: 1000 },
                auth: adminAuth,
            })
        ).rejects.toThrow(/요청이 너무 많습니다/);
        expect(mockCheckRateLimitByUid).toHaveBeenCalledWith("confirmPayment", "admin-1", 10, 60);
        expect(mockRunTransaction).not.toHaveBeenCalled();
    });
});
