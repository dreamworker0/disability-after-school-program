/**
 * purgeOrganizationData 에뮬레이터 통합 테스트.
 *
 * 이 함수는 기관의 전체 데이터를 지우는 **파괴적** 동작이라 mock 테스트만으로는 부족하다.
 * 실제 Firestore(에뮬레이터)에 문서를 심어놓고, 정말 남는 게 없는지 · 다른 기관을
 * 건드리지 않는지 · 서브컬렉션까지 사라지는지를 확인한다.
 */
import { initializeTestApp, getTestFirestore, cleanupAll, clearFirestoreData } from "./emulator.setup";
import { purgeOrganizationData, ORG_SCOPED_COLLECTIONS } from "../utils/purgeOrganizationData";

const ORG = "org-target";
const OTHER_ORG = "org-bystander";

describe("Integration: purgeOrganizationData", () => {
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
    });

    /** 두 기관에 각 컬렉션마다 문서를 1건씩 심는다. */
    async function seed() {
        for (const orgId of [ORG, OTHER_ORG]) {
            await db.collection("organizations").doc(orgId).set({ name: orgId, status: "approved" });
            for (const target of ORG_SCOPED_COLLECTIONS) {
                await db
                    .collection(target.collection)
                    .doc(`${target.collection}-${orgId}`)
                    .set({ [target.orgField]: orgId, marker: orgId });
            }
            // 서브컬렉션: organizations/{orgId}/dailyPlanTemplates 와 beneficiaries/{id}/hourHistories
            await db
                .collection("organizations").doc(orgId)
                .collection("dailyPlanTemplates").doc("tmpl-1")
                .set({ label: "기본형" });
            await db
                .collection("beneficiaries").doc(`beneficiaries-${orgId}`)
                .collection("hourHistories").doc("2026-01")
                .set({ orgId, allottedHours: 66 });
        }
    }

    it("대상 기관의 모든 컬렉션 문서를 삭제한다", async () => {
        await seed();

        const results = await purgeOrganizationData(ORG);

        for (const target of ORG_SCOPED_COLLECTIONS) {
            const left = await db
                .collection(target.collection)
                .where(target.orgField, "==", ORG)
                .get();
            expect({ collection: target.collection, size: left.size })
                .toEqual({ collection: target.collection, size: 0 });
        }

        // 기관 문서까지 사라졌는지
        const orgDoc = await db.collection("organizations").doc(ORG).get();
        expect(orgDoc.exists).toBe(false);

        // 결과 리포트에 기관 문서가 마지막으로 포함된다
        expect(results[results.length - 1]).toEqual({ collection: "organizations", deleted: 1 });
    });

    it("서브컬렉션까지 재귀 삭제한다", async () => {
        await seed();

        await purgeOrganizationData(ORG);

        const templates = await db
            .collection("organizations").doc(ORG)
            .collection("dailyPlanTemplates").get();
        expect(templates.size).toBe(0);

        const histories = await db
            .collection("beneficiaries").doc(`beneficiaries-${ORG}`)
            .collection("hourHistories").get();
        expect(histories.size).toBe(0);
    });

    it("다른 기관의 데이터는 건드리지 않는다", async () => {
        await seed();

        await purgeOrganizationData(ORG);

        for (const target of ORG_SCOPED_COLLECTIONS) {
            const left = await db
                .collection(target.collection)
                .where(target.orgField, "==", OTHER_ORG)
                .get();
            expect({ collection: target.collection, size: left.size })
                .toEqual({ collection: target.collection, size: 1 });
        }
        const otherOrg = await db.collection("organizations").doc(OTHER_ORG).get();
        expect(otherOrg.exists).toBe(true);

        const otherTemplates = await db
            .collection("organizations").doc(OTHER_ORG)
            .collection("dailyPlanTemplates").get();
        expect(otherTemplates.size).toBe(1);
    });

    it("두 번 실행해도 안전하다 (멱등)", async () => {
        await seed();

        await purgeOrganizationData(ORG);
        const second = await purgeOrganizationData(ORG);

        // 두 번째 실행은 지울 게 없다 (기관 문서 리포트는 항상 1로 기록된다)
        const domainDeletes = second
            .filter(r => r.collection !== "organizations")
            .reduce((sum, r) => sum + r.deleted, 0);
        expect(domainDeletes).toBe(0);
    });

    it("데이터가 없는 기관도 오류 없이 처리한다", async () => {
        await db.collection("organizations").doc("empty-org").set({ name: "빈 기관", status: "approved" });

        const results = await purgeOrganizationData("empty-org");

        const total = results.reduce((sum, r) => sum + r.deleted, 0);
        expect(total).toBe(1); // 기관 문서 1건뿐
        expect((await db.collection("organizations").doc("empty-org").get()).exists).toBe(false);
    });
});
