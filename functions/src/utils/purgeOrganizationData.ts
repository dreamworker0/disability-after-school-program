/**
 * purgeOrganizationData — 기관의 모든 도메인 데이터를 영구 삭제한다.
 *
 * 왜 Cloud Function 인가:
 * 클라이언트에서는 이 정리를 할 수 없다. 보안 규칙의 읽기·삭제 조건이
 * `isOrgMember(resource.data.orgId)` 라서, 기관 문서와 소속 users 가 사라지는 순간
 * 그 orgId 를 Custom Claims 에 가진 사용자가 존재할 수 없게 된다. 즉 기관만 먼저 지우면
 * 남은 데이터는 **앱에서 읽지도 지우지도 못하는 영구 고아**가 된다.
 *
 * 순서도 그래서 중요하다 — 도메인 데이터를 먼저 지우고 기관 문서를 마지막에 지운다.
 * 중간에 실패하면 기관 문서가 남아 있으므로 그대로 다시 호출하면 된다(멱등).
 *
 * Firestore 뿐 아니라 **Storage 도 지운다**. 기관 신청 시 올린 고유번호증 사본은
 * `organizations/{orgId}/uniqueNumberImage.*` 에 저장되고, 그 다운로드 URL 은
 * `?alt=media&token=...` 형식이라 **storage.rules 를 우회해** 토큰만 알면 누구나 받을 수 있다.
 * 즉 Firestore 문서만 지우면 "앱에서 안 보일 뿐 실제로는 파기되지 않은" 상태가 된다.
 *
 * 컬렉션별 격리 필드명이 다르다는 점에 주의 (`docs/firestore-field-naming.md`).
 */
import { getFirestore } from "firebase-admin/firestore";
import { getStorage } from "firebase-admin/storage";

interface OrgScopedCollection {
    collection: string;
    orgField: "orgId" | "organizationId";
    /** true 면 문서의 서브컬렉션까지 재귀 삭제 (예: beneficiaries/{id}/hourHistories) */
    recursive?: boolean;
}

/**
 * 기관 단위로 격리된 최상위 컬렉션 목록.
 * `organizations/{orgId}` 서브컬렉션들은 마지막 recursiveDelete 가 한 번에 처리하므로
 * 여기 나열하지 않는다.
 *
 * 의도적으로 제외한 것:
 * - `orgApplications` : 기관 신청 이력. 승인/거절 통계를 위해 슈퍼관리자가 보관한다.
 * - `orders` / `payments` : 결제 원장. uid 기준이며 회계상 보존 대상이다.
 */
export const ORG_SCOPED_COLLECTIONS: readonly OrgScopedCollection[] = [
    { collection: "activityRecords", orgField: "orgId" },
    { collection: "activityPlans", orgField: "orgId" },
    { collection: "beneficiaryMonthlyActivities", orgField: "orgId" },
    { collection: "beneficiaries", orgField: "orgId", recursive: true },
    { collection: "classMatchings", orgField: "organizationId" },
    { collection: "programs", orgField: "orgId" },
    // groups 는 사용 중단된 레거시 컬렉션이지만, 남은 문서를 정리하려면 목록에 있어야 한다.
    { collection: "groups", orgField: "orgId" },
    { collection: "voucherPayments", orgField: "orgId" },
    { collection: "substituteStaff", orgField: "orgId" },
    { collection: "notifications", orgField: "organizationId" },
    { collection: "feedbacks", orgField: "organizationId" },
    { collection: "users", orgField: "organizationId" },
];

export interface PurgeResult {
    collection: string;
    deleted: number;
}

/**
 * 기관의 도메인 데이터 + 기관 문서(서브컬렉션 포함)를 모두 삭제한다.
 *
 * @returns 컬렉션별 삭제 건수
 */
export async function purgeOrganizationData(orgId: string): Promise<PurgeResult[]> {
    const db = getFirestore();
    const results: PurgeResult[] = [];

    for (const target of ORG_SCOPED_COLLECTIONS) {
        // select() 로 문서 ID 만 받아 메모리 사용을 줄인다.
        const snap = await db
            .collection(target.collection)
            .where(target.orgField, "==", orgId)
            .select()
            .get();

        if (snap.empty) {
            results.push({ collection: target.collection, deleted: 0 });
            continue;
        }

        if (target.recursive) {
            // 서브컬렉션(hourHistories 등)까지 함께 제거
            for (const doc of snap.docs) {
                await db.recursiveDelete(doc.ref);
            }
        } else {
            const writer = db.bulkWriter();
            for (const doc of snap.docs) {
                void writer.delete(doc.ref);
            }
            await writer.close();
        }

        results.push({ collection: target.collection, deleted: snap.size });
    }

    // Storage 파일(고유번호증 사본 등)은 기관 문서보다 **먼저** 지운다.
    // 여기서 실패하면 예외가 그대로 올라가 기관 문서가 남고, 다시 호출하면 같은 지점부터
    // 재시도된다. 반대 순서였다면 기관 문서가 사라진 뒤라 어느 파일이 미아인지 알 수 없다.
    results.push({ collection: "storage", deleted: await purgeOrgStorage(orgId) });

    // 마지막으로 기관 문서 + 모든 서브컬렉션
    // (customHolidays·preRegistered·dailyPlanTemplates·scheduleSettings·stats 등)
    await db.recursiveDelete(db.collection("organizations").doc(orgId));
    results.push({ collection: "organizations", deleted: 1 });

    return results;
}

/**
 * 기관 폴더(`organizations/{orgId}/`) 아래 Storage 파일을 모두 삭제한다.
 *
 * 버킷이 없는 환경(일부 에뮬레이터 구성)에서는 조회 자체가 실패하는데, 그 때문에
 * 기관 삭제 전체를 막지는 않는다 — 지울 파일이 있는지조차 확인할 수 없는 상황이라
 * 재시도해도 결과가 같기 때문이다. 대신 경고를 남겨 수동 확인이 가능하게 한다.
 *
 * @returns 삭제한 파일 수 (확인 불가 시 0)
 */
async function purgeOrgStorage(orgId: string): Promise<number> {
    const prefix = `organizations/${orgId}/`;

    // 버킷 획득까지 try 안에 둔다 — 기본 버킷이 설정되지 않은 환경에서는 bucket() 자체가
    // 던지는데, 그것 때문에 기관 삭제 전체가 막히면 안 된다.
    let bucket: ReturnType<ReturnType<typeof getStorage>["bucket"]>;
    let files: { name: string }[];
    try {
        bucket = getStorage().bucket();
        [files] = await bucket.getFiles({ prefix });
    } catch (err: unknown) {
        console.warn(
            `[purgeOrganizationData] Storage 조회 실패로 파일 정리를 건너뜀 (${prefix}):`,
            (err as Error).message
        );
        return 0;
    }

    if (files.length === 0) return 0;

    // 삭제는 실패를 삼키지 않는다 — 파기 대상 서류가 남는 것이므로 호출부가 재시도해야 한다.
    await bucket.deleteFiles({ prefix, force: false });
    console.log(`[purgeOrganizationData] Storage 파일 ${files.length}건 삭제 (${prefix})`);
    return files.length;
}

/** 로그용 한 줄 요약 */
export function summarizePurge(results: PurgeResult[]): string {
    const nonEmpty = results.filter((r) => r.deleted > 0);
    const total = results.reduce((sum, r) => sum + r.deleted, 0);
    return `총 ${total}건 (${nonEmpty.map((r) => `${r.collection} ${r.deleted}`).join(", ") || "없음"})`;
}
