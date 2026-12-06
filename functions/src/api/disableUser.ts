/**
 * disableUser — 직원 비활성화 (Soft Delete)
 * onCall 함수: 관리자가 직원을 비활성화할 때 호출
 *
 * 접근 권한을 실제로 회수한다: Custom Claims 초기화 + refresh token 폐기 + Auth 계정 disable.
 * firestore.rules 는 users.status 를 검사하지 않고 claims 만 신뢰하므로, status 만 바꾸면
 * 비활성화된 사용자가 기존 토큰으로 계속 접근할 수 있다(무기한). restoreUser 가 대칭 복구한다.
 */
import { onCall, HttpsError } from "firebase-functions/v2/https";
import { getFirestore, FieldValue } from "firebase-admin/firestore";
import { revokeUserAccess } from "../utils/authRevocation";
import { assertCallerActive } from "../utils/callerGuard";

export const disableUser = onCall(
    {
        region: "asia-northeast3",
        enforceAppCheck: true,
    },
    async (request) => {
        if (!request.auth) {
            throw new HttpsError("unauthenticated", "로그인이 필요합니다.");
        }

        const uid: unknown = request.data?.uid;
        if (typeof uid !== "string" || !uid || uid.length > 128 || uid.includes("/")) {
            throw new HttpsError("invalid-argument", "비활성화할 사용자 UID가 필요합니다.");
        }

        // 자기 자신 비활성화 방지
        if (uid === request.auth.uid) {
            throw new HttpsError("failed-precondition", "자기 자신은 비활성화할 수 없습니다.");
        }

        const db = getFirestore();

        try {
            // 1. 호출자가 관리자(admin) 또는 슈퍼관리자(superAdmin)인지 확인
            const callerDoc = await db.collection("users").doc(request.auth.uid).get();
            const callerRole = callerDoc.data()?.role;
            if (callerRole !== "admin" && callerRole !== "superAdmin") {
                throw new HttpsError("permission-denied", "관리자만 직원을 비활성화할 수 있습니다.");
            }
            // 비활성화된 관리자의 남은 ID 토큰(최대 1시간)으로는 못 한다 — utils/callerGuard.ts
            await assertCallerActive(request.auth, callerDoc.data());

            // 2. 대상 사용자 존재 확인 + 교차 기관 검증 (reactivateUser 와 같은 가드를 쓴다 — 주간활동과 동일)
            const targetDoc = await db.collection("users").doc(uid).get();
            if (!targetDoc.exists) {
                throw new HttpsError("not-found", "사용자를 찾을 수 없습니다.");
            }
            const target = targetDoc.data() || {};
            if (callerRole === "admin") {
                // 호출자 orgId 가 유효한 문자열인지 먼저 검증 — 빈 값끼리 !== 비교를 통과해
                // 기관 격리가 뚫리는 것을 방지한다(anonymized 사용자는 orgId 가 null).
                const callerOrgId = callerDoc.data()?.organizationId;
                if (typeof callerOrgId !== "string" || !callerOrgId) {
                    throw new HttpsError("permission-denied", "유효한 기관 정보가 없습니다.");
                }
                if (callerOrgId !== target.organizationId) {
                    throw new HttpsError("permission-denied", "다른 기관의 직원을 비활성화할 수 없습니다.");
                }
            }
            // 권한 상승 방지: admin 은 superAdmin 계정을 건드릴 수 없다.
            // superAdmin 도 같은 기관 소속일 수 있어, 이 가드가 없으면 기관 admin 이
            // superAdmin 의 claims·refresh token·Auth 계정을 회수할 수 있다.
            if (callerRole === "admin" && target.role === "superAdmin") {
                throw new HttpsError("permission-denied", "권한이 없습니다.");
            }

            // 3. 접근 권한 즉시 회수 (claims 초기화 + refresh token 폐기 + Auth 계정 disable)
            //    status 기록보다 먼저 수행 — 이후 문서 update 가 실패하더라도 접근은 확실히
            //    차단된 상태로 남도록(fail-safe) 한다.
            await revokeUserAccess(uid, { disable: true });

            // 4. users 문서의 status를 'disabled'로 변경 (soft delete — UI 표시/복구 기준)
            await db.collection("users").doc(uid).update({
                status: "disabled",
                disabledAt: FieldValue.serverTimestamp(),
            });

            console.log(`직원 비활성화 완료: ${uid} (호출자: ${request.auth.uid})`);
            return { success: true };
        } catch (err: unknown) {
            console.error("직원 비활성화 실패:", (err as Error).message);
            if (err instanceof HttpsError) throw err;
            // 내부 예외 문자열은 시스템 정보가 섞일 수 있어 클라이언트에 그대로 노출하지 않는다
            throw new HttpsError("internal", "직원 비활성화 처리 중 오류가 발생했습니다.");
        }
    }
);
