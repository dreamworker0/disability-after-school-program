import { initializeTestApp, getTestFirestore, cleanupAll, clearFirestoreData, clearAuthUsers } from "./emulator.setup";
import { getFirestore } from "firebase-admin/firestore";
import { computeAllDashboardStats } from "../caching/computeDashboardStats"; 

describe("Integration Test: computeDashboardStats", () => {
    let db: FirebaseFirestore.Firestore;

    beforeAll(() => {
        initializeTestApp();
        db = getTestFirestore();
    });

    beforeEach(async () => {
        await clearFirestoreData();
        await clearAuthUsers();
    });

    afterAll(async () => {
        await cleanupAll();
    });

    it("should aggregate activity records into cache schema version 2 without vehicle collection reads", async () => {
        // 1. 테스트용 Mock 데이터 세팅
        const orgId = "test-org-123";
        const now = new Date();
        // 활동기록은 최근 30일 윈도우(`where("date", ">=", ...)`)로 조회되므로
        // 집계에 포함되려면 date 필드(로컬 YYYY-MM-DD)가 필요하다.
        const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;

        // 기관 세팅 (approved 상태)
        await db.collection("organizations").doc(orgId).set({
            name: "테스트 복지센터",
            status: "approved",
            createdAt: now,
            approvedAt: now,
            lat: 37.0,
            lng: 127.0
        });

        // 유저 세팅 (employee 2명)
        await db.collection("users").doc("user-1").set({
            role: "employee",
            organizationId: orgId,
            theme: "dark"
        });
        await db.collection("users").doc("user-2").set({
            role: "employee",
            organizationId: orgId,
            theme: "light"
        });

        // 활동 기록 세팅 (최근 1개, 활동시간 60분)
        await db.collection("activityRecords").doc("log-1").set({
            organizationId: orgId,
            createdBy: "user-1",
            date: todayStr,
            createdAt: now,
            startTime: "09:00",
            endTime: "10:00"
        });

        // 2. computeDashboardStats 실행
        const collectionSpy = jest.spyOn(db, "collection");
        try {
            await computeAllDashboardStats();
        } finally {
            const collectionNames = collectionSpy.mock.calls.map(([name]) => name);
            expect(collectionNames).not.toContain("favorites");
            expect(collectionNames).not.toContain("reservations");
            collectionSpy.mockRestore();
        }

        // 3. 결과 검증 (system/ 경로 확인)
        const statsDoc = await db.doc("system/dashboardStats").get();
        const stats = statsDoc.data();
        
        expect(statsDoc.exists).toBe(true);
        expect(stats?.approvedOrgs).toBe(1);
        expect(stats?.totalUsers).toBe(2);
        expect(stats?.schemaVersion).toBe(2);
        expect(stats?.totalRecords).toBe(1);
        expect(stats?.totalActivityMinutes).toBe(60);
        expect(stats).not.toHaveProperty("totalDistance");
        expect(stats?.themeStats.dark).toBe(1);
        expect(stats?.themeStats.light).toBe(1);
        
        // 특정 기관별 캐시 검증
        const orgStatsDoc = await db.doc(`system/dashboardStats_${orgId}`).get();
        expect(orgStatsDoc.exists).toBe(true);
        expect(orgStatsDoc.data()?.schemaVersion).toBe(2);
        expect(orgStatsDoc.data()?.totalRecords).toBe(1);
        expect(orgStatsDoc.data()?.totalActivityMinutes).toBe(60);
    });

    it("should handle empty collections without throwing errors", async () => {
        // 데이터가 없는 상태에서 실행
        await computeAllDashboardStats();

        const statsDoc = await db.doc("system/dashboardStats").get();
        const stats = statsDoc.data();
        
        expect(statsDoc.exists).toBe(true);
        expect(stats?.approvedOrgs).toBe(0);
        expect(stats?.totalUsers).toBe(0);
        expect(stats?.schemaVersion).toBe(2);
        expect(stats?.totalRecords).toBe(0);
        expect(stats?.totalActivityMinutes).toBe(0);
    });
});
