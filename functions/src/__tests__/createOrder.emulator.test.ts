import { initializeTestApp, getTestFirestore, cleanupAll, clearFirestoreData } from "./emulator.setup";
import fft from "firebase-functions-test";
import { createOrder } from "../api/createOrder";
import { UNIT_PRICE_PER_BENEFICIARY } from "../utils/payment";

// Firebase Functions Test SDK 초기화
const testEnv = fft({ projectId: "demo-vehicle-log" });
const wrappedCreateOrder = testEnv.wrap(createOrder);

const ORG = "org-pay-1";

describe("Integration Test: createOrder API", () => {
    let db: FirebaseFirestore.Firestore;

    beforeAll(() => {
        initializeTestApp();
        db = getTestFirestore();
    });

    beforeEach(async () => {
        await clearFirestoreData();
    });

    afterAll(async () => {
        await cleanupAll();
        testEnv.cleanup();
    });

    const seedBeneficiaries = async (orgId: string, n: number, extra: Record<string, unknown> = {}, prefix = "b") => {
        const batch = db.batch();
        for (let i = 0; i < n; i++) {
            batch.set(db.collection("beneficiaries").doc(`${orgId}-${prefix}${i}`), {
                orgId,
                name: `이용자${i}`,
                ...extra,
            });
        }
        await batch.commit();
    };

    // 과금은 활성 이용자만 센다(2026-11). isActive 가 없는 기존 문서는 활성으로 본다.
    it("bills only active beneficiaries (isActive:false excluded, missing field counted)", async () => {
        await seedBeneficiaries(ORG, 2);                               // 필드 없음 → 활성
        await seedBeneficiaries(ORG, 1, { isActive: true }, "a");      // 명시적 활성
        await seedBeneficiaries(ORG, 3, { isActive: false }, "x");     // 종결·비활성 → 제외

        const result = await wrappedCreateOrder({
            data: {},
            auth: { uid: "admin-1", token: { role: "admin", orgId: ORG } as any },
        });

        expect(result.beneficiaryCount).toBe(3);
        expect(result.amount).toBe(3 * UNIT_PRICE_PER_BENEFICIARY);
    });

    it("rejects when every beneficiary is inactive", async () => {
        await seedBeneficiaries(ORG, 2, { isActive: false });
        await expect(
            wrappedCreateOrder({
                data: {},
                auth: { uid: "admin-1", token: { role: "admin", orgId: ORG } as any },
            })
        ).rejects.toThrow("결제할 이용자가 없습니다. 이용자를 먼저 등록해 주세요.");
    });

    it("admin can create an order with server-computed amount", async () => {
        await seedBeneficiaries(ORG, 3);

        const result = await wrappedCreateOrder({
            data: {},
            auth: { uid: "admin-1", token: { role: "admin", orgId: ORG } as any },
        });

        expect(result.beneficiaryCount).toBe(3);
        expect(result.amount).toBe(3 * UNIT_PRICE_PER_BENEFICIARY);
        expect(result.orderId).toMatch(/^order_/);

        // orders 문서가 PENDING 으로 기록됐는지 확인
        const orderDoc = await db.collection("orders").doc(result.orderId).get();
        expect(orderDoc.exists).toBe(true);
        expect(orderDoc.data()?.status).toBe("PENDING");
        expect(orderDoc.data()?.amount).toBe(3 * UNIT_PRICE_PER_BENEFICIARY);
    });

    it("employee CANNOT create an order (role guard)", async () => {
        await seedBeneficiaries(ORG, 2);

        await expect(
            wrappedCreateOrder({
                data: {},
                auth: { uid: "emp-1", token: { role: "employee", orgId: ORG } as any },
            })
        ).rejects.toThrow("결제는 기관 관리자만 진행할 수 있습니다.");
    });

    it("rejects caller without orgId claim", async () => {
        await expect(
            wrappedCreateOrder({
                data: {},
                auth: { uid: "no-org", token: { role: "admin" } as any },
            })
        ).rejects.toThrow("소속 기관 정보가 없습니다.");
    });

    it("rejects when the org has no beneficiaries to bill", async () => {
        await expect(
            wrappedCreateOrder({
                data: {},
                auth: { uid: "admin-1", token: { role: "admin", orgId: ORG } as any },
            })
        ).rejects.toThrow("결제할 이용자가 없습니다. 이용자를 먼저 등록해 주세요.");
    });
});
