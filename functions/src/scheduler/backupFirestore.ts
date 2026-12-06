/**
 * backupFirestore — 매주 일요일 새벽 3시(KST) Firestore 자동 백업
 *
 * 백업 대상 버킷: FIREBASE_CONFIG 의 storageBucket. 2024년 이후 생성된 Firebase
 * 프로젝트의 기본 버킷은 `<project>.appspot.com` 이 **아니라** `<project>.firebasestorage.app` 이다.
 * 예전 코드는 `.appspot.com` 을 하드코딩해, 버킷이 없으면 console.error 한 줄만 남기고 조용히 실패했다
 * (에러를 삼켜 retryCount 재시도도 돌지 않았다). 통합돌봄 앱과 같은 방식으로 고쳤다(2026-10-07).
 *
 * 스케줄: timeZone 이 Asia/Seoul 이므로 cron 도 KST 기준이다. 예전 "0 18 * * 0" 은 UTC 로 착각한 값이라
 * 실제로는 **일요일 18:00 KST** 에 돌았다.
 *
 * ⚠️ 실행 서비스 계정에 IAM 권한이 필요하다 — 프로젝트 `roles/datastore.importExportAdmin` +
 * 대상 버킷 `roles/storage.admin`(통합돌봄 앱 2026-08-16 PERMISSION_DENIED 사례). 코드로는 못 고치는
 * 부분이라 OPERATIONS.md §4.2 에 확인 절차를 적어 두었다.
 * 이 버킷의 `backups/` 접두사는 storage-lifecycle.json 의 90일 삭제 규칙을 받는다.
 */
import { onSchedule } from "firebase-functions/v2/scheduler";
import { log } from "../utils/helpers";

// eslint-disable-next-line @typescript-eslint/no-require-imports
const firestoreAdmin = require("@google-cloud/firestore");

/** 내보내기에 필요한 FirestoreAdminClient 의 최소 모양 — 테스트에서 가짜로 대체한다. */
export interface BackupClient {
    databasePath(projectId: string, database: string): string;
    exportDocuments(request: {
        name: string;
        outputUriPrefix: string;
        collectionIds: string[];
    }): Promise<[{ name?: string | null }, ...unknown[]]>;
}

type LogFn = typeof log;

/**
 * 내보내기를 시작하고 결과를 기록한다. 실패하면 ERROR 로그(→ Sentry + Discord 알림)를 남기고
 * 다시 throw 한다(→ retryCount 재시도).
 *
 * 조용히 실패하는 백업은 없는 백업보다 위험하다 — 복구가 필요한 순간에야 드러나기 때문이다.
 *
 * 한계: exportDocuments 는 장기 실행 작업을 **시작**만 한다. 시작 뒤 작업 자체가 실패하는
 * 경우는 여기서 잡히지 않는다(작업 상태 확인은 OPERATIONS.md §4.2. 완료 확인·파기 게이트는
 * 주간활동 앱 ADR-0020 방식으로 후속 검토).
 */
export async function runFirestoreBackup(
    client: BackupClient,
    projectId: string,
    outputUri: string,
    logFn: LogFn = log,
): Promise<void> {
    try {
        const [response] = await client.exportDocuments({
            name: client.databasePath(projectId, "(default)"),
            outputUriPrefix: outputUri,
            collectionIds: [],
        });
        logFn("INFO", "backupFirestore", "Firestore 백업 시작", {
            outputUri,
            operation: response?.name ?? "",
        });
    } catch (err: unknown) {
        // retryCount: 1 이라 일시적 오류라면 재시도가 성공할 수 있다 — 그 경우 이어서 INFO 가 남는다.
        logFn("ERROR", "backupFirestore", "Firestore 주간 백업 실패 — 이번 주 백업이 없을 수 있음", {
            outputUri,
            error: err instanceof Error ? err.message : String(err),
        });
        throw err;
    }
}

/** 기본 스토리지 버킷 이름을 런타임 설정에서 읽는다(하드코딩 금지). */
export function resolveBackupBucket(
    firebaseConfig: string | undefined,
    projectId: string,
): string {
    if (firebaseConfig) {
        try {
            const parsed: unknown = JSON.parse(firebaseConfig);
            const bucket = (parsed as { storageBucket?: unknown })?.storageBucket;
            if (typeof bucket === "string" && bucket.length > 0) {
                return bucket.replace(/^gs:\/\//, "");
            }
        } catch {
            // 파싱 실패는 아래 폴백으로
        }
    }
    return `${projectId}.firebasestorage.app`;
}

/**
 * 백업 폴더명용 'YYYY-MM-DD' — **KST 기준**.
 *
 * 서버는 UTC 라 `toISOString()`을 그대로 쓰면 03:00 KST 실행분이 전날(토요일) 날짜로 찍혀
 * OPERATIONS 의 "최신 일요일 폴더 확인" 절차와 어긋난다(주간활동 앱과 동일한 +9h 방식).
 */
export function getKSTDateString(date: Date): string {
    const kst = new Date(date.getTime() + 9 * 60 * 60 * 1000);
    return `${kst.getUTCFullYear()}-${String(kst.getUTCMonth() + 1).padStart(2, "0")}-${String(kst.getUTCDate()).padStart(2, "0")}`;
}

export const backupFirestore = onSchedule(
    {
        schedule: "0 3 * * 0", // 매주 일요일 03:00 KST (timeZone 이 Asia/Seoul 이므로 KST 기준)
        timeZone: "Asia/Seoul",
        retryCount: 1,
    },
    async function () {
        const projectId = process.env.GCLOUD_PROJECT || process.env.GCP_PROJECT;
        if (!projectId) {
            log("ERROR", "backupFirestore", "projectId 를 확인할 수 없어 백업을 중단한다");
            throw new Error("projectId를 확인할 수 없어 백업을 중단한다.");
        }

        const bucket = resolveBackupBucket(process.env.FIREBASE_CONFIG, projectId);
        const outputUri = `gs://${bucket}/backups/firestore/${getKSTDateString(new Date())}`;

        const client: BackupClient = new firestoreAdmin.v1.FirestoreAdminClient();
        await runFirestoreBackup(client, projectId, outputUri);
    }
);
