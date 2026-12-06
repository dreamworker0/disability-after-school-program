/**
 * cleanupUserReferences — users/{uid} 문서가 삭제되면 그 직원을 가리키던 참조를 정리한다.
 *
 * 배경: 기관에서 직원을 제거하거나(`handleRemoveMember`) 직원이 스스로 기관을 나가면
 * (`leaveOrganization`) users 문서가 하드 삭제된다. 그러면 `classMatchings.staffId/staffIds`
 * 와 `beneficiaries.assignedStaffUids` 에 존재하지 않는 uid 가 남는다.
 *
 * 왜 트리거인가: 삭제 경로가 둘(슈퍼관리자 제거 / 본인 이탈)이고 권한도 다르다.
 * 특히 본인 이탈은 employee 권한이라 classMatchings·beneficiaries 를 쓸 수 없다.
 * 호출부마다 정리를 붙이면 반드시 빠지는 곳이 생기므로 트리거로 한 곳에 모은다.
 *
 * 정리 로직 본체와 그 근거는 `utils/userReferenceCleanup.ts` 에 있다
 * (에뮬레이터 통합 테스트가 그쪽을 직접 검증한다).
 */
import { onDocumentDeleted } from "firebase-functions/firestore";
import { cleanupUserOrgReferences } from "../utils/userReferenceCleanup";

export const cleanupUserReferences = onDocumentDeleted(
    {
        document: "users/{uid}",
        region: "asia-northeast3",
    },
    async (event) => {
        const uid = event.params.uid;
        const data = event.data?.data();
        if (!data) return;

        const orgId = data.organizationId as string | undefined;
        if (!orgId) return; // 기관 소속이 아니었으면 정리할 참조가 없다
        if (data.role === "superAdmin") return;

        try {
            const departedName = typeof data.name === "string" ? data.name : "";
            const result = await cleanupUserOrgReferences(orgId, uid, departedName);

            if (result.classMatchings > 0 || result.beneficiaries > 0) {
                console.log(
                    `[cleanupUserReferences] uid=${uid} org=${orgId} — 반별매칭 ${result.classMatchings}건, 이용자 담당 ${result.beneficiaries}건 정리`
                );
            }
        } catch (err: unknown) {
            // 트리거 실패가 삭제를 되돌리지는 못한다. 로그만 남기고 진단 스크립트가 잡도록 한다.
            console.error(
                `[cleanupUserReferences] 정리 실패 uid=${uid} org=${orgId}:`,
                (err as Error).message
            );
        }
    }
);
