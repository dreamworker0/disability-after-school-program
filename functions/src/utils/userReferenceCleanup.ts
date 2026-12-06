/**
 * userReferenceCleanup — 기관을 떠난 직원을 가리키던 참조를 정리한다.
 *
 * 트리거(`triggers/cleanupUserReferences.ts`)에서 호출한다. 로직을 유틸로 분리한 이유는
 * 두 가지다 — 에뮬레이터 통합 테스트에서 실제 Firestore 동작을 검증할 수 있고,
 * `getFirestore()` 를 호출 시점에 지연 평가해 모듈 로드 순서에 묶이지 않는다.
 *
 * 왜 익명화(tombstone)가 아닌 참조 정리인가:
 * `onUserDelete`(Auth 탈퇴)는 문서를 남기고 익명화하지만, 그때도 `organizationId` 를 null 로
 * 지운다 — 기관 멤버 쿼리(`where organizationId == orgId`)에 잡히지 않게 하려는 의도적
 * 동작이다. 기관 이탈도 `organizationId` 가 비어야 초대 코드 화면으로 갈 수 있다
 * (`AuthGuard`). 어느 쪽이든 그 문서는 기관 멤버 조회 결과에서 사라지므로 "문서를 남기면
 * 이름이 해석된다"는 기대는 성립하지 않는다. 남은 uid 를 지우는 것이 맞다.
 */
import { getFirestore, FieldValue } from "firebase-admin/firestore";

export interface UserReferenceCleanupResult {
    classMatchings: number;
    beneficiaries: number;
}

/** 기관 자체가 정리 중이면(soft delete/탈퇴/영구삭제) 참조 정리는 의미가 없다. */
export async function isOrgBeingPurged(orgId: string): Promise<boolean> {
    const db = getFirestore();
    const orgSnap = await db.collection("organizations").doc(orgId).get();
    if (!orgSnap.exists) return true;
    const status = orgSnap.data()?.status;
    return status === "deleted" || status === "withdrawn";
}

/**
 * 반별 매칭에서 담당자 uid 를 제거한다.
 * 담당자가 아무도 남지 않고 별도 표기명도 없으면, 월간활동보고서의 담당 제공인력 칸이
 * 빈칸이 되지 않도록 떠난 직원의 이름을 `staffNameOverride` 로 남긴다.
 */
export async function cleanClassMatchings(
    orgId: string,
    uid: string,
    departedName: string
): Promise<number> {
    const db = getFirestore();
    const col = db.collection("classMatchings");
    // staffIds(복수) 와 staffId(단수 레거시) 를 모두 훑는다.
    const [byArray, byLegacy] = await Promise.all([
        col.where("organizationId", "==", orgId).where("staffIds", "array-contains", uid).get(),
        col.where("organizationId", "==", orgId).where("staffId", "==", uid).get(),
    ]);

    const targets = new Map<string, FirebaseFirestore.QueryDocumentSnapshot>();
    for (const d of [...byArray.docs, ...byLegacy.docs]) targets.set(d.id, d);
    if (targets.size === 0) return 0;

    const writer = db.bulkWriter();
    for (const doc of targets.values()) {
        const data = doc.data();
        const staffIds: string[] = Array.isArray(data.staffIds) ? data.staffIds : [];
        const remaining = staffIds.filter((id: string) => id !== uid);

        const update: Record<string, unknown> = { staffIds: remaining };
        if (data.staffId === uid) update.staffId = remaining[0] ?? "";

        const hasOverride = typeof data.staffNameOverride === "string" && data.staffNameOverride !== "";
        if (remaining.length === 0 && !hasOverride && departedName) {
            update.staffNameOverride = departedName;
        }

        void writer.update(doc.ref, update);
    }
    await writer.close();
    return targets.size;
}

/** 이용자의 담당 직원 목록에서 uid 를 제거한다. */
export async function cleanAssignedStaff(orgId: string, uid: string): Promise<number> {
    const db = getFirestore();
    const snap = await db
        .collection("beneficiaries")
        .where("orgId", "==", orgId)
        .where("assignedStaffUids", "array-contains", uid)
        .get();
    if (snap.empty) return 0;

    const writer = db.bulkWriter();
    for (const doc of snap.docs) {
        void writer.update(doc.ref, { assignedStaffUids: FieldValue.arrayRemove(uid) });
    }
    await writer.close();
    return snap.size;
}

/**
 * 기관을 떠난 직원의 참조를 모두 정리한다.
 * 기관이 정리 중이면 아무것도 하지 않는다(0건 반환).
 */
export async function cleanupUserOrgReferences(
    orgId: string,
    uid: string,
    departedName: string
): Promise<UserReferenceCleanupResult> {
    if (await isOrgBeingPurged(orgId)) {
        return { classMatchings: 0, beneficiaries: 0 };
    }
    const [classMatchings, beneficiaries] = await Promise.all([
        cleanClassMatchings(orgId, uid, departedName),
        cleanAssignedStaff(orgId, uid),
    ]);
    return { classMatchings, beneficiaries };
}
