/**
 * auditOrphanReferences — 주 1회 고아 참조 탐지 (알림만, 쓰기 없음)
 *
 * 삭제 가드(`beneficiaryDeletionGuard`)와 캐스케이드가 앞으로 생길 고아를 막지만,
 * Firestore 보안 규칙으로는 "다른 컬렉션에 참조가 없음"을 강제할 수 없다.
 * 가드를 우회하는 경로(콘솔 직접 삭제, 마이그레이션 스크립트, 트리거 실패)는 언제든 생기므로
 * **차단과 별개로 탐지 장치**를 둔다. 발견해도 지우지 않는다 — 활동기록은 정산 근거라
 * 사람이 확인해야 하고, 자동 삭제는 이 함수가 절대 해서는 안 되는 일이다.
 *
 * 참조 목록은 `src/lib/firestore/beneficiaryReferences.ts` 를 prebuild 가 복사해 공유한다.
 * (앱 가드·진단 스크립트·이 감사가 같은 목록을 본다 — 갈라지면 "가드는 막았는데 감사는
 * 못 찾는" 상태가 된다)
 *
 * 비용: 참조 컬렉션을 전량 스캔한다. `select()` 로 필요한 필드만 받지만 문서당 읽기 1회는
 * 발생하므로, 읽은 문서 수를 로그에 남겨 비용이 보이도록 한다.
 */
import { getFirestore } from "firebase-admin/firestore";
import { onSchedule } from "firebase-functions/v2/scheduler";
import { sendDiscordAlert } from "../utils/discord";
import { BENEFICIARY_REFERENCES } from "../utils/beneficiaryReferences";

interface OrphanFinding {
    orgId: string;
    orgName: string;
    collection: string;
    label: string;
    policy: string;
    orphanDocs: number;
    orphanBeneficiaries: number;
}

async function auditOrg(
    db: FirebaseFirestore.Firestore,
    orgId: string,
    orgName: string
): Promise<{ findings: OrphanFinding[]; docsRead: number }> {
    const benSnap = await db.collection("beneficiaries").where("orgId", "==", orgId).select().get();
    const benIds = new Set(benSnap.docs.map((d) => d.id));
    let docsRead = benSnap.size;

    const findings: OrphanFinding[] = [];
    for (const ref of BENEFICIARY_REFERENCES) {
        const ignore = ref.ignoreWhen;
        const fields = ignore ? [ref.field, ignore.field] : [ref.field];
        const snap = await db
            .collection(ref.collection)
            .where(ref.orgField, "==", orgId)
            .select(...fields)
            .get();
        docsRead += snap.size;

        const orphanIds = new Set<string>();
        let orphanDocs = 0;
        for (const d of snap.docs) {
            const beneficiaryId = d.get(ref.field);
            // 값이 비어 있으면 "이용자 미지정"(예: 반 공통 활동계획)이라 고아가 아니다.
            if (typeof beneficiaryId !== "string" || beneficiaryId === "") continue;
            if (benIds.has(beneficiaryId)) continue;
            // 삭제 가드가 세지 않는 문서(ignoreWhen — 예: 활동기록 툼스톤 status:'hidden')는
            // 감사도 세지 않는다. 가드는 이런 문서만 남은 이용자의 삭제를 허용하므로, 여기서
            // 세면 정상 삭제 뒤에도 매주 "가드를 우회했다"는 오경보가 난다.
            // 가드와 같은 "정확히 일치" 기준이다 — 필드가 없는 레거시 문서는 계속 센다.
            if (ignore && d.get(ignore.field) === ignore.value) continue;
            orphanIds.add(beneficiaryId);
            orphanDocs++;
        }

        if (orphanDocs > 0) {
            findings.push({
                orgId,
                orgName,
                collection: ref.collection,
                label: ref.label,
                policy: ref.policy,
                orphanDocs,
                orphanBeneficiaries: orphanIds.size,
            });
        }
    }

    return { findings, docsRead };
}

export const auditOrphanReferences = onSchedule(
    {
        // 매주 화요일 05:00 KST (백업·purge 스케줄과 겹치지 않게). timeZone 이 Asia/Seoul 이라 cron 도 KST 기준 —
        // 예전 "0 20 * * 1" 은 UTC 로 착각한 값이라 실제로는 월요일 20:00 KST 에 돌았다.
        schedule: "0 5 * * 2",
        timeZone: "Asia/Seoul",
        retryCount: 0,
        timeoutSeconds: 540,
        memory: "512MiB",
    },
    async function () {
        const db = getFirestore();

        try {
            // 정리 대기 중인 기관(deleted/withdrawn)은 어차피 purge 대상이라 제외한다.
            const orgSnap = await db.collection("organizations").where("status", "==", "approved").get();
            if (orgSnap.empty) {
                console.log("[auditOrphanReferences] 대상 기관 없음");
                return;
            }

            const allFindings: OrphanFinding[] = [];
            let totalDocsRead = 0;
            for (const orgDoc of orgSnap.docs) {
                const orgName = (orgDoc.data().name as string) || orgDoc.id;
                try {
                    const { findings, docsRead } = await auditOrg(db, orgDoc.id, orgName);
                    allFindings.push(...findings);
                    totalDocsRead += docsRead;
                } catch (err: unknown) {
                    // 한 기관이 실패해도 나머지는 계속 본다.
                    console.error(
                        `[auditOrphanReferences] 기관 감사 실패 "${orgName}" (${orgDoc.id}):`,
                        (err as Error).message
                    );
                }
            }

            console.log(
                `[auditOrphanReferences] 기관 ${orgSnap.size}곳 감사 완료 — 문서 ${totalDocsRead}건 읽음, 발견 ${allFindings.length}건`
            );

            if (allFindings.length === 0) return;

            const totalDocs = allFindings.reduce((sum, f) => sum + f.orphanDocs, 0);
            // block 정책(활동기록)에 고아가 있으면 가드를 우회한 삭제가 있었다는 뜻이라 더 심각하다.
            const hasBlocking = allFindings.some((f) => f.policy === "block");

            allFindings.forEach((f) => {
                console.warn(
                    `[auditOrphanReferences] ${f.orgName}(${f.orgId}) ${f.collection}: ` +
                    `고아 ${f.orphanDocs}건 (삭제된 이용자 ${f.orphanBeneficiaries}명) [${f.policy}]`
                );
            });

            await sendDiscordAlert({
                title: `${hasBlocking ? "🛑" : "⚠️"} 고아 참조 발견 — 삭제된 이용자를 가리키는 문서 ${totalDocs}건`,
                description: hasBlocking
                    ? "보존 대상(활동기록)에 고아가 있습니다. 삭제 가드를 우회한 경로가 있다는 뜻이므로 원인 확인이 필요합니다. 자동 삭제하지 않았습니다."
                    : "종속 데이터에 고아가 남아 있습니다. 자동 삭제하지 않았습니다.",
                color: hasBlocking ? 16711680 : 16766720,
                fields: allFindings.slice(0, 20).map((f) => ({
                    name: `${f.orgName} · ${f.label}`,
                    value: `${f.orphanDocs}건 / 삭제된 이용자 ${f.orphanBeneficiaries}명 (${f.policy})`,
                    inline: false,
                })),
            });

            if (allFindings.length > 20) {
                console.warn(
                    `[auditOrphanReferences] Discord 알림에 상위 20건만 포함 — 전체 ${allFindings.length}건은 위 로그 참고`
                );
            }
        } catch (err: unknown) {
            console.error("[auditOrphanReferences] 감사 실패:", (err as Error).message);
        }
    }
);
