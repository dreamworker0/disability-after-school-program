/**
 * cleanupCertificateImages — 매일 KST 새벽 4시 45분 실행
 *
 * 스케줄: timeZone 이 Asia/Seoul 이므로 cron 도 KST 기준이다. 예전 "0 19 * * *" 는 UTC 로 착각한
 * 값이라 실제로는 **매일 19:00 KST**(저녁)에 돌았다. 04:00 은 일요일 autoPurgeOrgs(04:00)와
 * 겹치므로 — 둘 다 organizations 문서를 건드린다 — purge·cleanupRateLimits(04:30) 뒤인 04:45 로 둔다.
 *
 * 접수 후 30일 경과한 기관의 고유번호증 사본을 Storage에서 삭제하고
 * Firestore uniqueNumberImageUrl 필드를 초기화한다.
 *
 * 대상 선정에 **쿼리 필터를 쓰지 않는 이유**:
 *   - `where("status","==","approved")` 로 좁히면 반려(`rejected`)된 신청 서류가 어느 정리
 *     경로에도 들어가지 않는다(autoPurgeOrgs 는 deleted/withdrawn 만 본다). 파기 정책이
 *     사실상 승인 기관에만 적용되던 문제.
 *   - `where("approvedAt","<=",...)` 같은 부등호 필터는 **그 필드가 없는 문서를 결과에서
 *     통째로 제외**한다. approvedAt 이 없는 승인 기관은 실재한다고 코드가 이미 전제하고
 *     있다(`triggers/trackFirstEmployee.ts`, `OrgCardHeader.tsx`). 그런 기관의 서류는
 *     영구 보관됐다. (같은 트랩이 `src/lib/firestore/beneficiaries.ts` 에도 문서화돼 있다)
 *
 * organizations 는 소규모 컬렉션이라 전량 조회 후 코드에서 판정하는 편이 안전하다.
 * 판정 기준시각은 approvedAt → rejectedAt → createdAt 순으로 있는 것을 쓴다.
 *
 * **심사 대기(`pending`) 신청은 절대 지우지 않는다.** 슈퍼관리자가 아직 보지 않은 서류를
 * 지우면 심사 화면(OrgAppCard)에서 고유번호증을 볼 수 없고 OCR 재검증도 막힌다. 반려→대기
 * 되돌리기는 rejectedAt 을 null 로 비우므로, 날짜 기준만 쓰면 오래된 신청을 되돌린 직후
 * 다음 실행에서 서류가 사라진다. 그래서 날짜보다 먼저 **심사가 끝난 상태(허용 목록)** 인지를
 * 본다 — 상태가 없거나 모르는 값이면 클라이언트 스키마(`orgStatusSchema.catch('pending')`)와
 * 똑같이 대기로 취급해 남긴다. Storage 삭제는 되돌릴 수 없으므로 애매하면 보관한다.
 */
import { getFirestore } from "firebase-admin/firestore";
import { getStorage } from "firebase-admin/storage";
import { onSchedule } from "firebase-functions/v2/scheduler";

/** 서류 보유 상한 (일) */
export const CERTIFICATE_RETENTION_DAYS = 30;

/**
 * 심사가 끝나 서류 사본을 파기해도 되는 기관 상태 (허용 목록).
 * `pending`(심사 대기)은 여기에 없다 — 절대 지우지 않는다.
 * 상태 값 정의: src/schemas/organization.ts `orgStatusSchema`
 */
export const CLEANUP_ELIGIBLE_STATUSES: ReadonlySet<string> = new Set([
    "approved",
    "rejected",
    "withdrawn",
    "deleted",
]);

/** Firestore Timestamp / Date / ISO 문자열을 Date 로 정규화. 판독 불가면 null. */
function toDate(value: unknown): Date | null {
    if (!value) return null;
    if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
    if (typeof value === "object" && typeof (value as { toDate?: unknown }).toDate === "function") {
        const d = (value as { toDate: () => Date }).toDate();
        return Number.isNaN(d.getTime()) ? null : d;
    }
    if (typeof value === "string" || typeof value === "number") {
        const d = new Date(value);
        return Number.isNaN(d.getTime()) ? null : d;
    }
    return null;
}

/**
 * 이 기관의 증빙 사본을 지울 때가 됐는지 판정한다.
 *
 * 심사가 끝나지 않은 기관(`pending`·상태 없음·모르는 값)은 날짜와 무관하게 **남긴다**.
 *
 * 심사가 끝난 기관인데 기준시각을 하나도 읽을 수 없으면 **지운다** — 언제 올라왔는지 알 수
 * 없는 서류를 무기한 보관하는 쪽이 개인정보 최소보유 원칙에 어긋난다. (문서 자체는 남고 사본만 지운다)
 */
export function shouldCleanupCertificate(
    data: { status?: unknown; approvedAt?: unknown; rejectedAt?: unknown; createdAt?: unknown },
    now: Date,
    retentionDays = CERTIFICATE_RETENTION_DAYS,
): boolean {
    if (typeof data.status !== "string" || !CLEANUP_ELIGIBLE_STATUSES.has(data.status)) return false;
    const cutoff = new Date(now.getTime() - retentionDays * 24 * 60 * 60 * 1000);
    const basis = toDate(data.approvedAt) ?? toDate(data.rejectedAt) ?? toDate(data.createdAt);
    if (!basis) return true;
    return basis <= cutoff;
}

export const cleanupCertificateImages = onSchedule(
    {
        schedule: "45 4 * * *", // 매일 04:45 KST (timeZone 이 Asia/Seoul 이므로 KST 기준)
        timeZone: "Asia/Seoul",
        retryCount: 1,
    },
    async function () {
        const db = getFirestore();
        const bucket = getStorage().bucket();
        const now = new Date();

        try {
            const orgsSnap = await db
                .collection("organizations")
                .select("name", "status", "approvedAt", "rejectedAt", "createdAt", "uniqueNumberImageUrl")
                .get();

            const targets = orgsSnap.docs.filter((d) => {
                const data = d.data();
                if (!data.uniqueNumberImageUrl) return false;
                return shouldCleanupCertificate(data, now);
            });

            if (targets.length === 0) {
                console.log("No certificate images to clean up.");
                return;
            }

            let totalCleaned = 0;

            for (const orgDoc of targets) {
                const orgId = orgDoc.id;
                const data = orgDoc.data();
                const orgName = (data.name as string) || orgId;

                try {
                    // Storage에서 파일 삭제 (jpg, pdf 모두 시도)
                    const extensions = ["jpg", "pdf"];
                    for (const ext of extensions) {
                        const filePath = `organizations/${orgId}/uniqueNumberImage.${ext}`;
                        const file = bucket.file(filePath);
                        const [exists] = await file.exists();
                        if (exists) {
                            await file.delete();
                            console.log(`Deleted: ${filePath}`);
                        }
                    }

                    // Firestore URL 필드 초기화
                    await orgDoc.ref.update({ uniqueNumberImageUrl: "" });
                    totalCleaned++;
                    console.log(`Cleaned certificate for "${orgName}" (${orgId}, status=${data.status})`);
                } catch (err: unknown) {
                    console.error(
                        `Failed to clean certificate for "${orgName}" (${orgId}):`,
                        (err as Error).message
                    );
                }
            }

            console.log(`Certificate cleanup complete: ${totalCleaned} images deleted.`);
        } catch (err: unknown) {
            console.error("Certificate cleanup failed:", (err as Error).message);
        }
    }
);
