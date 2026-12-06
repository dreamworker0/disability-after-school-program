/**
 * withdrawOrganization — 기관 자진 탈퇴 (onCall)
 *
 * 기관관리자(admin)가 자신의 기관을 서비스에서 자진 탈퇴시킨다.
 * 클라이언트가 직접 organizations.status / users 문서를 조작하면 보안 규칙에 막히므로
 * (admin 은 status·deletedAt 등 생명주기 필드를 수정할 수 없음) Admin SDK 로 서버사이드 처리한다.
 *
 * 동작은 슈퍼관리자 soft-delete(deleteOrganization) 와 동일하되,
 * status 를 'deleted' 가 아닌 'withdrawn' 으로 기록하고 탈퇴 사유를 함께 저장해
 * 슈퍼관리자가 자진 이탈을 통계적으로 구분/추적할 수 있게 한다.
 * deletedAt 을 함께 설정하므로 기존 autoPurgeOrgs(30일 후 영구삭제) 흐름을 그대로 재사용한다.
 */
import { onCall, HttpsError } from "firebase-functions/v2/https";
import { getFirestore, FieldValue } from "firebase-admin/firestore";
import { revokeManyUserAccess } from "../utils/authRevocation";

export const withdrawOrganization = onCall(
    {
        region: "asia-northeast3",
        enforceAppCheck: true,
    },
    async (request) => {
        // 1. 인증 확인
        if (!request.auth) {
            throw new HttpsError("unauthenticated", "로그인이 필요합니다.");
        }
        const uid = request.auth.uid;

        // 2. 파라미터 검증 (사유 카테고리 필수, 자유 텍스트 선택)
        const { reason, reasonDetail } = request.data as {
            reason?: string;
            reasonDetail?: string;
        };
        if (!reason || typeof reason !== "string") {
            throw new HttpsError("invalid-argument", "탈퇴 사유를 선택해주세요.");
        }
        const detail = typeof reasonDetail === "string" ? reasonDetail.slice(0, 1000) : "";

        const db = getFirestore();

        try {
            // 3. 호출자가 해당 기관의 admin 인지 확인 (orgId 는 입력받지 않고 본인 문서에서 도출)
            const callerDoc = await db.collection("users").doc(uid).get();
            const callerData = callerDoc.data();
            const orgId = callerData?.organizationId as string | undefined;
            if (callerData?.role !== "admin" || !orgId) {
                throw new HttpsError(
                    "permission-denied",
                    "기관 관리자만 기관을 탈퇴할 수 있습니다."
                );
            }

            // 4. 기관 존재/상태 확인
            const orgRef = db.collection("organizations").doc(orgId);
            const orgSnap = await orgRef.get();
            if (!orgSnap.exists) {
                throw new HttpsError("not-found", "기관을 찾을 수 없습니다.");
            }
            if (orgSnap.data()?.status !== "approved") {
                throw new HttpsError(
                    "failed-precondition",
                    "승인된 기관만 탈퇴할 수 있습니다."
                );
            }

            // 5. 소속 직원 문서 일괄 삭제 + 기관 상태 전환 (deleteOrganization 패턴 재사용)
            //    직원 문서 삭제 → 재로그인 시 초대 코드 화면으로 이동 (기존 동작과 동일)
            const usersSnap = await db
                .collection("users")
                .where("organizationId", "==", orgId)
                .get();

            const memberUids = usersSnap.docs.map((userDoc) => userDoc.id);

            const batch = db.batch();
            usersSnap.docs.forEach((userDoc) => {
                batch.delete(userDoc.ref);
            });
            batch.update(orgRef, {
                status: "withdrawn",
                withdrawnAt: FieldValue.serverTimestamp(),
                deletedAt: FieldValue.serverTimestamp(), // 30일 후 autoPurgeOrgs 영구삭제 기준
                withdrawalReason: reason,
                withdrawalReasonDetail: detail,
                withdrawnBy: uid,
            });
            await batch.commit();

            // 탈퇴 확정 후 구성원 접근 즉시 회수 — 문서 삭제만으로는 이미 발급된 ID 토큰(~1h)이
            // 살아있어 탈퇴 기관 데이터에 계속 접근 가능하다. (commit 이후에 회수해, commit 실패 시
            // 활성 기관 구성원을 잘못 잠그지 않도록 한다.)
            await revokeManyUserAccess(memberUids);

            console.log(
                `[withdrawOrganization] 탈퇴 완료: orgId=${orgId}, by=${uid}, reason=${reason}, users=${usersSnap.size}`
            );

            return { success: true, orgId };
        } catch (err: unknown) {
            if (err instanceof HttpsError) throw err;
            console.error("[withdrawOrganization] 처리 실패:", (err as Error).message);
            throw new HttpsError(
                "internal",
                "기관 탈퇴 처리 중 오류가 발생했습니다. 다시 시도해주세요."
            );
        }
    }
);
