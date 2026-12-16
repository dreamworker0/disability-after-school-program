import { initializeTestApp, getTestFirestore, cleanupAll, clearFirestoreData, clearAuthUsers } from "./emulator.setup";
import fft from "firebase-functions-test";
import { getAuth } from "firebase-admin/auth";
import { disableUser } from "../api/disableUser";
import { reactivateUser } from "../api/reactivateUser";

const testEnv = fft({ projectId: "demo-vehicle-log" });

/** 호출자 ID 토큰 — auth_time 은 계정 생성 이후여야 callerGuard 의 폐기 판정을 통과한다. */
const callerToken = () => ({ auth_time: Math.floor(Date.now() / 1000) + 1 });
const wrappedDisableUser = testEnv.wrap(disableUser);
const wrappedReactivateUser = testEnv.wrap(reactivateUser);

describe("Integration Test: disableUser → reactivateUser round-trip", () => {
    let db: FirebaseFirestore.Firestore;

    beforeAll(() => {
        initializeTestApp();
        db = getTestFirestore();
    });

    beforeEach(async () => {
        await clearFirestoreData();
        await clearAuthUsers();
        // disableUser 는 호출자가 지금도 유효한지(Auth 계정 활성·토큰 미폐기) 확인한다(utils/callerGuard.ts).
        // 호출자 Auth 계정이 있어야 하고, 토큰 auth_time 이 계정 생성 이후여야 한다.
        await getAuth().createUser({ uid: "admin-uid-123", email: "admin@example.com" });
    });

    afterAll(async () => {
        await cleanupAll();
        testEnv.cleanup();
    });

    it("disable revokes access, reactivate restores it (Auth enabled + claims back)", async () => {
        const orgId = "org-1";
        const adminUid = "admin-uid-123";
        const targetUid = "employee-uid-456";
        const auth = getAuth();

        await auth.createUser({ uid: targetUid, email: "emp@example.com" });
        await auth.setCustomUserClaims(targetUid, { role: "employee", orgId });
        await db.collection("users").doc(adminUid).set({ role: "admin", organizationId: orgId, status: "active" });
        await db.collection("users").doc(targetUid).set({ role: "employee", organizationId: orgId, status: "active" });

        // 1) 비활성화 → 접근 회수 + 문서 status:disabled
        await wrappedDisableUser({ data: { uid: targetUid }, auth: { uid: adminUid, token: callerToken() as any } });
        let target = await auth.getUser(targetUid);
        expect(target.disabled).toBe(true);
        expect(target.customClaims ?? {}).toEqual({});
        expect((await db.collection("users").doc(targetUid).get()).data()?.status).toBe("disabled");

        // 2) 재활성화 → 접근 복원(claims) + 문서 status:active 원자적 복구
        await wrappedReactivateUser({ data: { uid: targetUid }, auth: { uid: adminUid, token: callerToken() as any } });
        target = await auth.getUser(targetUid);
        expect(target.disabled).toBe(false);
        expect(target.customClaims).toEqual({ role: "employee", orgId });
        expect((await db.collection("users").doc(targetUid).get()).data()?.status).toBe("active");
    });

    it("blocks an admin from reactivating a user in another organization", async () => {
        const adminUid = "admin-uid-123";
        const targetUid = "employee-uid-456";
        const auth = getAuth();

        await auth.createUser({ uid: targetUid, email: "emp2@example.com" });
        await db.collection("users").doc(adminUid).set({ role: "admin", organizationId: "org-1", status: "active" });
        await db.collection("users").doc(targetUid).set({ role: "employee", organizationId: "org-2", status: "disabled" });

        await expect(
            wrappedReactivateUser({ data: { uid: targetUid }, auth: { uid: adminUid, token: callerToken() as any } })
        ).rejects.toThrow("다른 기관의 직원을 재활성화할 수 없습니다.");
    });

    it("blocks a disabled admin (leftover ID token) from reactivating anyone", async () => {
        const adminUid = "admin-uid-123";
        const targetUid = "employee-uid-456";
        const auth = getAuth();

        await auth.createUser({ uid: targetUid, email: "emp3@example.com" });
        await db.collection("users").doc(adminUid).set({ role: "admin", organizationId: "org-1", status: "disabled" });
        await db.collection("users").doc(targetUid).set({ role: "admin", organizationId: "org-1", status: "disabled" });

        await expect(
            wrappedReactivateUser({ data: { uid: targetUid }, auth: { uid: adminUid, token: callerToken() as any } })
        ).rejects.toThrow("비활성화된 계정은 이 작업을 할 수 없습니다.");
        expect((await auth.getUser(targetUid)).disabled).toBe(false); // 만든 그대로 — 재활성화 처리 안 됨
        expect((await db.collection("users").doc(targetUid).get()).data()?.status).toBe("disabled");
    });
});
