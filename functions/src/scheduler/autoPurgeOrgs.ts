/**
 * autoPurgeOrgs — 매주 일요일 새벽 4시(KST) soft-deleted/탈퇴 기관 30일 후 영구 삭제
 * 대상: status === 'deleted'(슈퍼관리자 삭제) 또는 'withdrawn'(기관 자진 탈퇴).
 * 두 경우 모두 deletedAt 을 설정하므로 deletedAt <= 30일전 기준으로 함께 purge 한다.
 */
import { getFirestore } from "firebase-admin/firestore";
import { onSchedule } from "firebase-functions/v2/scheduler";
import { revokeManyUserAccess } from "../utils/authRevocation";
import { purgeOrganizationData, summarizePurge } from "../utils/purgeOrganizationData";

export const autoPurgeOrgs = onSchedule(
    {
        schedule: "0 4 * * 0", // 매주 일요일 04:00 KST (timeZone 이 Asia/Seoul 이라 KST 기준 — 예전 "0 19" 는 UTC 로 착각해 실제 19:00 KST 에 돌았다. 03:00 백업 1시간 뒤)
        timeZone: "Asia/Seoul",
        retryCount: 1,
    },
    async function () {
        const db = getFirestore();
        const thirtyDaysAgo = new Date();
        thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

        try {
            // status === 'deleted'(운영자 삭제) + 'withdrawn'(자진 탈퇴) 모두 대상
            const [deletedSnap, withdrawnSnap] = await Promise.all([
                db
                    .collection("organizations")
                    .where("status", "==", "deleted")
                    .where("deletedAt", "<=", thirtyDaysAgo)
                    .get(),
                db
                    .collection("organizations")
                    .where("status", "==", "withdrawn")
                    .where("deletedAt", "<=", thirtyDaysAgo)
                    .get(),
            ]);

            const purgeTargets = [...deletedSnap.docs, ...withdrawnSnap.docs];

            if (purgeTargets.length === 0) {
                console.log("No organizations to purge.");
                return;
            }

            let totalPurged = 0;

            for (const orgDoc of purgeTargets) {
                const orgId = orgDoc.id;
                const orgName = (orgDoc.data().name as string) || orgId;

                try {
                    const usersSnap = await db
                        .collection("users")
                        .where("organizationId", "==", orgId)
                        .get();

                    // uid 는 users 문서가 지워지기 전에 확보한다.
                    const memberUids = usersSnap.docs.map((userDoc) => userDoc.id);

                    // 기관의 도메인 데이터까지 전량 삭제.
                    // (이전에는 users + 기관 문서만 지워 이용자·활동기록 등이 그대로 남았고,
                    //  규칙상 그 orgId 를 가진 사용자가 사라져 앱에서 접근 불가능한 고아가 됐다)
                    const results = await purgeOrganizationData(orgId);

                    // 영구삭제 확정 후 잔존 세션 토큰까지 폐기 (탈퇴 시 미회수됐을 경우 대비)
                    await revokeManyUserAccess(memberUids);

                    totalPurged++;
                    console.log(`Purged org "${orgName}" (${orgId}) — ${summarizePurge(results)}`);
                } catch (err: unknown) {
                    console.error(`Failed to purge org "${orgName}" (${orgId}):`, (err as Error).message);
                }
            }

            console.log(`Auto-purge complete: ${totalPurged} organizations permanently deleted.`);
        } catch (err: unknown) {
            console.error("Auto-purge failed:", (err as Error).message);
        }
    }
);
