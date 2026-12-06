/**
 * purgeOrganization — 기관 영구 삭제 (onCall, 슈퍼관리자 전용)
 *
 * 기존에는 클라이언트(`permanentDeleteOrganization`)가 users 문서와 기관 문서만 지웠다.
 * 그 결과 이용자·활동기록·활동계획·반별매칭 등 기관의 모든 도메인 데이터가 남았고,
 * 보안 규칙상 그 orgId 를 가진 사용자가 더는 존재할 수 없어 앱에서 접근조차 불가능한
 * 영구 고아가 됐다. Admin SDK 로 서버에서 전량 정리한다.
 */
import { onCall, HttpsError } from "firebase-functions/v2/https";
import { getFirestore } from "firebase-admin/firestore";
import { revokeManyUserAccess } from "../utils/authRevocation";
import { purgeOrganizationData, summarizePurge } from "../utils/purgeOrganizationData";

export const purgeOrganization = onCall(
    {
        region: "asia-northeast3",
        enforceAppCheck: true,
        // 대형 기관은 문서 수가 많아 기본 60초로는 부족하다.
        timeoutSeconds: 540,
        memory: "512MiB",
    },
    async (request) => {
        if (!request.auth) {
            throw new HttpsError("unauthenticated", "로그인이 필요합니다.");
        }
        // 슈퍼관리자만 — Custom Claims 기준(클라이언트 입력을 신뢰하지 않는다)
        if (request.auth.token.role !== "superAdmin") {
            throw new HttpsError("permission-denied", "슈퍼관리자만 기관을 영구 삭제할 수 있습니다.");
        }

        const { orgId } = request.data as { orgId?: string };
        if (!orgId || typeof orgId !== "string") {
            throw new HttpsError("invalid-argument", "orgId 가 필요합니다.");
        }

        const db = getFirestore();
        const orgRef = db.collection("organizations").doc(orgId);
        const orgSnap = await orgRef.get();
        if (!orgSnap.exists) {
            throw new HttpsError("not-found", "기관을 찾을 수 없습니다.");
        }
        const orgName = (orgSnap.data()?.name as string) || orgId;

        // 데이터 삭제 전에 소속 uid 를 확보한다 — users 문서가 지워지면 알 수 없다.
        const usersSnap = await db
            .collection("users")
            .where("organizationId", "==", orgId)
            .select()
            .get();
        const memberUids = usersSnap.docs.map((d) => d.id);

        try {
            const results = await purgeOrganizationData(orgId);
            // 영구삭제 확정 후 잔존 세션 토큰 폐기
            await revokeManyUserAccess(memberUids);
            console.log(`purgeOrganization: "${orgName}" (${orgId}) — ${summarizePurge(results)}`);
            return { orgId, results };
        } catch (err: unknown) {
            console.error(`purgeOrganization 실패 "${orgName}" (${orgId}):`, (err as Error).message);
            // 기관 문서는 마지막에 지우므로, 실패 시 남아 있어 그대로 재시도할 수 있다.
            throw new HttpsError("internal", "기관 영구 삭제에 실패했습니다. 다시 시도해 주세요.");
        }
    }
);
