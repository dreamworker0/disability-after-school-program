/**
 * 백업 대상 버킷 해석 회귀 테스트.
 *
 * `<project>.appspot.com` 하드코딩 때문에 내보내기가 조용히 실패하던 것을 고쳤다.
 * 2024년 이후 생성된 Firebase 프로젝트의 기본 버킷은 `.firebasestorage.app` 이다.
 * 실패는 ERROR 로그(→ Sentry + Discord)로 운영자에게 알려야 한다. (통합돌봄 앱 테스트에서 이식)
 */
jest.mock("../utils/helpers", () => ({ log: jest.fn() }));

import { getKSTDateString, resolveBackupBucket, runFirestoreBackup, type BackupClient } from "../scheduler/backupFirestore";

const PROJECT = "disability-after-school";
const OUTPUT = `gs://${PROJECT}.firebasestorage.app/backups/firestore/2026-09-27`;

function fakeClient(exportDocuments: BackupClient["exportDocuments"]): BackupClient {
    return {
        databasePath: (projectId, database) => `projects/${projectId}/databases/${database}`,
        exportDocuments,
    };
}

// 실패가 console.error 로만 남으면 아무도 모른다 — ERROR 로그(→ Sentry + Discord)가 나가야 한다.
describe("runFirestoreBackup", () => {
    it("성공하면 INFO 만 남기고 ERROR 알림을 보내지 않는다", async () => {
        const logFn = jest.fn();
        const exportDocuments = jest.fn().mockResolvedValue([{ name: "operations/123" }]);

        await runFirestoreBackup(fakeClient(exportDocuments), PROJECT, OUTPUT, logFn);

        expect(exportDocuments).toHaveBeenCalledWith({
            name: `projects/${PROJECT}/databases/(default)`,
            outputUriPrefix: OUTPUT,
            collectionIds: [],
        });
        expect(logFn).toHaveBeenCalledWith("INFO", "backupFirestore", expect.any(String),
            expect.objectContaining({ outputUri: OUTPUT, operation: "operations/123" }));
        expect(logFn).not.toHaveBeenCalledWith("ERROR", expect.anything(), expect.anything(), expect.anything());
    });

    it("실패하면 ERROR 로그(알림)를 남기고 다시 throw 한다", async () => {
        const logFn = jest.fn();
        const failure = new Error("7 PERMISSION_DENIED");
        const exportDocuments = jest.fn().mockRejectedValue(failure);

        await expect(runFirestoreBackup(fakeClient(exportDocuments), PROJECT, OUTPUT, logFn))
            .rejects.toBe(failure);

        expect(logFn).toHaveBeenCalledWith("ERROR", "backupFirestore", expect.any(String),
            expect.objectContaining({ outputUri: OUTPUT, error: "7 PERMISSION_DENIED" }));
    });
});

describe("resolveBackupBucket", () => {
    it("FIREBASE_CONFIG 의 storageBucket 을 그대로 쓴다", () => {
        const config = JSON.stringify({
            projectId: PROJECT,
            storageBucket: `${PROJECT}.firebasestorage.app`,
        });
        expect(resolveBackupBucket(config, PROJECT))
            .toBe(`${PROJECT}.firebasestorage.app`);
    });

    it("gs:// 접두사가 붙어 와도 버킷 이름만 남긴다", () => {
        const config = JSON.stringify({ storageBucket: `gs://${PROJECT}.firebasestorage.app` });
        expect(resolveBackupBucket(config, PROJECT))
            .toBe(`${PROJECT}.firebasestorage.app`);
    });

    it("FIREBASE_CONFIG 가 없으면 .firebasestorage.app 으로 폴백한다 (.appspot.com 금지)", () => {
        const bucket = resolveBackupBucket(undefined, PROJECT);
        expect(bucket).toBe(`${PROJECT}.firebasestorage.app`);
        expect(bucket).not.toContain("appspot.com");
    });

    it("깨진 JSON·빈 storageBucket 도 폴백으로 처리한다", () => {
        expect(resolveBackupBucket("{not json", PROJECT))
            .toBe(`${PROJECT}.firebasestorage.app`);
        expect(resolveBackupBucket(JSON.stringify({ storageBucket: "" }), PROJECT))
            .toBe(`${PROJECT}.firebasestorage.app`);
        expect(resolveBackupBucket(JSON.stringify({ storageBucket: 42 }), PROJECT))
            .toBe(`${PROJECT}.firebasestorage.app`);
    });
});

describe("getKSTDateString — 백업 폴더 날짜", () => {
    it("일요일 03:00 KST 실행분은 UTC 로는 토요일이지만 일요일 날짜로 찍힌다", () => {
        // 2026-10-11(일) 03:00 KST = 2026-10-10(토) 18:00 UTC
        expect(getKSTDateString(new Date("2026-10-10T18:00:00Z"))).toBe("2026-10-11");
    });

    it("월·일을 두 자리로 맞춘다", () => {
        expect(getKSTDateString(new Date("2026-01-04T00:00:00Z"))).toBe("2026-01-04");
    });
});
