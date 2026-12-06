/**
 * userReferenceCleanup 에뮬레이터 통합 테스트.
 *
 * mock 테스트는 "어떤 update 를 만들었는가"만 본다. 여기서는 실제 Firestore 에
 * 문서를 심고 정리 후의 **최종 상태**를 확인한다 — 특히 array-contains 쿼리가
 * 의도대로 대상을 찾는지(복합 인덱스가 필요한 쿼리다)와 FieldValue.arrayRemove 결과.
 */
import { initializeTestApp, getTestFirestore, cleanupAll, clearFirestoreData } from "./emulator.setup";
import { cleanupUserOrgReferences } from "../utils/userReferenceCleanup";

const ORG = "org-1";
const LEAVING = "uid-leaving";
const STAYING = "uid-staying";
const DEPARTED_NAME = "김담당";

describe("Integration: cleanupUserOrgReferences", () => {
    let db: FirebaseFirestore.Firestore;

    beforeAll(() => {
        initializeTestApp();
        db = getTestFirestore();
    });

    beforeEach(async () => {
        await clearFirestoreData();
        await db.collection("organizations").doc(ORG).set({ name: "테스트 기관", status: "approved" });
    });

    afterAll(async () => {
        await cleanupAll();
    });

    it("담당자가 남아 있으면 uid 만 빼고 대표 담당자를 승계한다", async () => {
        await db.collection("classMatchings").doc("m1").set({
            organizationId: ORG,
            group: "A반",
            staffId: LEAVING,
            staffIds: [LEAVING, STAYING],
        });

        const result = await cleanupUserOrgReferences(ORG, LEAVING, DEPARTED_NAME);

        expect(result.classMatchings).toBe(1);
        const after = (await db.collection("classMatchings").doc("m1").get()).data();
        expect(after?.staffIds).toEqual([STAYING]);
        expect(after?.staffId).toBe(STAYING);
        // 담당자가 남아 있으므로 표기명을 채우지 않는다
        expect(after?.staffNameOverride).toBeUndefined();
    });

    it("담당자가 아무도 없으면 떠난 직원 이름을 표기명으로 남긴다", async () => {
        await db.collection("classMatchings").doc("m2").set({
            organizationId: ORG,
            group: "B반",
            staffId: LEAVING,
            staffIds: [LEAVING],
        });

        await cleanupUserOrgReferences(ORG, LEAVING, DEPARTED_NAME);

        const after = (await db.collection("classMatchings").doc("m2").get()).data();
        expect(after?.staffIds).toEqual([]);
        expect(after?.staffId).toBe("");
        // 월간활동보고서 담당 제공인력 칸이 빈칸이 되지 않도록 이름 보존
        expect(after?.staffNameOverride).toBe(DEPARTED_NAME);
    });

    it("이미 표기명이 있으면 덮어쓰지 않는다", async () => {
        await db.collection("classMatchings").doc("m3").set({
            organizationId: ORG,
            staffId: LEAVING,
            staffIds: [LEAVING],
            staffNameOverride: "기존표기",
        });

        await cleanupUserOrgReferences(ORG, LEAVING, DEPARTED_NAME);

        const after = (await db.collection("classMatchings").doc("m3").get()).data();
        expect(after?.staffNameOverride).toBe("기존표기");
    });

    it("staffIds 없이 staffId 만 있는 레거시 문서도 정리한다", async () => {
        await db.collection("classMatchings").doc("m4").set({
            organizationId: ORG,
            staffId: LEAVING,
        });

        const result = await cleanupUserOrgReferences(ORG, LEAVING, DEPARTED_NAME);

        expect(result.classMatchings).toBe(1);
        const after = (await db.collection("classMatchings").doc("m4").get()).data();
        expect(after?.staffId).toBe("");
        expect(after?.staffNameOverride).toBe(DEPARTED_NAME);
    });

    it("이용자의 담당 직원 목록에서 uid 를 제거한다", async () => {
        await db.collection("beneficiaries").doc("b1").set({
            orgId: ORG,
            name: "홍길동",
            assignedStaffUids: [LEAVING, STAYING],
        });

        const result = await cleanupUserOrgReferences(ORG, LEAVING, DEPARTED_NAME);

        expect(result.beneficiaries).toBe(1);
        const after = (await db.collection("beneficiaries").doc("b1").get()).data();
        expect(after?.assignedStaffUids).toEqual([STAYING]);
    });

    it("관련 없는 문서는 건드리지 않는다", async () => {
        await db.collection("classMatchings").doc("other").set({
            organizationId: ORG,
            staffId: STAYING,
            staffIds: [STAYING],
        });
        await db.collection("beneficiaries").doc("other-ben").set({
            orgId: ORG,
            name: "김철수",
            assignedStaffUids: [STAYING],
        });

        const result = await cleanupUserOrgReferences(ORG, LEAVING, DEPARTED_NAME);

        expect(result).toEqual({ classMatchings: 0, beneficiaries: 0 });
        expect((await db.collection("classMatchings").doc("other").get()).data()?.staffIds).toEqual([STAYING]);
        expect((await db.collection("beneficiaries").doc("other-ben").get()).data()?.assignedStaffUids).toEqual([STAYING]);
    });

    it("다른 기관의 같은 uid 참조는 건드리지 않는다", async () => {
        await db.collection("organizations").doc("org-2").set({ name: "다른 기관", status: "approved" });
        await db.collection("classMatchings").doc("m-other-org").set({
            organizationId: "org-2",
            staffId: LEAVING,
            staffIds: [LEAVING],
        });

        await cleanupUserOrgReferences(ORG, LEAVING, DEPARTED_NAME);

        const after = (await db.collection("classMatchings").doc("m-other-org").get()).data();
        expect(after?.staffIds).toEqual([LEAVING]);
    });

    it("기관이 정리 중(deleted)이면 아무것도 하지 않는다", async () => {
        await db.collection("organizations").doc(ORG).set({ name: "테스트 기관", status: "deleted" });
        await db.collection("classMatchings").doc("m5").set({
            organizationId: ORG,
            staffId: LEAVING,
            staffIds: [LEAVING],
        });

        const result = await cleanupUserOrgReferences(ORG, LEAVING, DEPARTED_NAME);

        expect(result).toEqual({ classMatchings: 0, beneficiaries: 0 });
        expect((await db.collection("classMatchings").doc("m5").get()).data()?.staffIds).toEqual([LEAVING]);
    });

    it("기관 문서가 없으면 아무것도 하지 않는다", async () => {
        await db.collection("organizations").doc(ORG).delete();
        await db.collection("classMatchings").doc("m6").set({
            organizationId: ORG,
            staffId: LEAVING,
            staffIds: [LEAVING],
        });

        const result = await cleanupUserOrgReferences(ORG, LEAVING, DEPARTED_NAME);

        expect(result).toEqual({ classMatchings: 0, beneficiaries: 0 });
    });
});
