import { getFirestore, FieldValue } from "firebase-admin/firestore";

/**
 * Auth 계정이 삭제된 사용자의 `users/{uid}` 문서를 익명화(tombstone)한다.
 *
 * 문서는 지우지 않는다 — 활동기록 등에 남은 작성자 참조가 깨지지 않도록 문서는 두고
 * 개인정보만 지운다(docs/decisions/0008-orphan-reference-policy.md).
 *
 * 반환: 익명화했으면 "anonymized", 문서가 없으면 "no-doc". 그 밖의 오류는 throw 한다.
 */
export async function anonymizeDeletedUser(uid: string): Promise<"anonymized" | "no-doc"> {
    const userRef = getFirestore().collection("users").doc(uid);
    try {
        await userRef.update({
            name: "*** (탈퇴된 사용자)",
            email: `deleted-user-${uid}@example.com`,
            phone: "***-****-****",
            status: "disabled",
            // role/organizationId 제거 — 삭제된 사용자가 기관 멤버 쿼리
            // (where organizationId == ...)나 admin 존재 판정에 잡히지 않도록 한다.
            role: null,
            organizationId: null,
            photoURL: "",
            // Timestamp 로 저장 — withdrawOrganization/deleteOrganization 등 다른 생명주기
            // 필드와 타입 일관성 유지(문자열/Timestamp 혼재 시 향후 범위 쿼리 누락 방지).
            deletedAt: FieldValue.serverTimestamp(),
        });
        return "anonymized";
    } catch (error: unknown) {
        // 5 = NOT_FOUND: 문서가 없으면 익명화할 것도 없다.
        if ((error as { code?: number }).code === 5) return "no-doc";
        throw error;
    }
}
