/**
 * reactivateUser — 소프트 비활성화된 직원의 접근 권한 재부여
 * onCall 함수: 기관 admin(또는 superAdmin)이 비활성화한 직원을 다시 활성화할 때 호출.
 *
 * disableUser 의 역동작을 서버에서 수행한다:
 *   - Auth 계정 re-enable (disabled: false)
 *   - Custom Claims(role/orgId) 복원 — 기존 users 문서 값 기준
 *   - users 문서 status:active 전환 — Auth/claims 와 원자적으로 함께 처리(불일치 방지).
 *
 * ⚠️ 기존 restoreUser 는 superAdmin 전용 + email/organizationId 필수 + 문서 .set() 재생성이라
 *    (삭제된 문서 복원 전용) admin 의 직원 재활성화에는 쓸 수 없다 — 그래서 별도 함수로 분리.
 */
import { onCall, HttpsError } from "firebase-functions/v2/https";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";
import { assertCallerActive } from "../utils/callerGuard";

export const reactivateUser = onCall(
    {
        region: "asia-northeast3",
        enforceAppCheck: true,
    },
    async (request) => {
        if (!request.auth) {
            throw new HttpsError("unauthenticated", "로그인이 필요합니다.");
        }

        const { uid } = request.data;
        // 문서 경로에 그대로 쓰이므로 형식을 먼저 확인한다(빈 값·슬래시·과도한 길이 차단)
        if (typeof uid !== "string" || !uid || uid.length > 128 || uid.includes("/")) {
            throw new HttpsError("invalid-argument", "재활성화할 사용자 UID가 필요합니다.");
        }
        if (uid === request.auth.uid) {
            throw new HttpsError("failed-precondition", "자기 자신은 처리할 수 없습니다.");
        }

        const db = getFirestore();
        const auth = getAuth();

        try {
            // 1. 호출자 권한 확인 (admin 또는 superAdmin)
            const callerDoc = await db.collection("users").doc(request.auth.uid).get();
            const callerRole = callerDoc.data()?.role;
            if (callerRole !== "admin" && callerRole !== "superAdmin") {
                throw new HttpsError("permission-denied", "관리자만 직원을 재활성화할 수 있습니다.");
            }
            // 비활성화된 관리자의 남은 ID 토큰(최대 1시간)으로는 못 한다 — utils/callerGuard.ts.
            // 막지 않으면 해고된 관리자가 함께 비활성화된 동료를 되살리고, 그 동료가 다시 자신을
            // 되살리는 식으로 회수를 무를 수 있었다(2026-12 보안 점검).
            await assertCallerActive(request.auth, callerDoc.data());

            // 2. 대상 존재 확인 + 교차 기관 차단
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
                    throw new HttpsError("permission-denied", "다른 기관의 직원을 재활성화할 수 없습니다.");
                }
            }
            // 권한 상승 방지: admin 은 superAdmin 계정을 건드릴 수 없다
            if (callerRole === "admin" && target.role === "superAdmin") {
                throw new HttpsError("permission-denied", "권한이 없습니다.");
            }

            // 3. Auth 계정 re-enable + Claims 복원 (문서의 role/orgId 기준)
            try {
                await auth.updateUser(uid, { disabled: false });
                await auth.setCustomUserClaims(uid, {
                    role: target.role || "employee",
                    orgId: target.organizationId || null,
                });
            } catch (err: unknown) {
                const code = (err as { code?: string }).code;
                if (code === "auth/user-not-found") {
                    throw new HttpsError("not-found", "해당 사용자의 인증 계정이 없습니다.");
                }
                throw err;
            }

            // 4. Firestore users 문서 status 를 서버사이드에서 함께 원자적으로 복구 —
            //    disableUser 와 대칭. 클라이언트 단절로 Auth 만 켜지고 DB 는 disabled 로
            //    남는 불일치를 방지한다.
            await db.collection("users").doc(uid).update({
                status: "active",
                disabledAt: null,
                resignedAt: null,
                onLeaveAt: null,
                leaveReason: "",
            });

            console.log(`직원 재활성화 완료: ${uid} (호출자: ${request.auth.uid})`);
            return { success: true };
        } catch (err: unknown) {
            console.error("직원 재활성화 실패:", (err as Error).message);
            if (err instanceof HttpsError) throw err;
            throw new HttpsError("internal", "직원 재활성화 처리 중 오류가 발생했습니다.");
        }
    }
);
