/**
 * cleanupOrphanFeedbackImages — 매일 KST 05:15 실행
 *
 * 건의(feedbacks) 문서에 붙지 않은 첨부 이미지를 Storage 에서 지운다.
 *
 * 2026-12 보안 점검: storage.rules 는 사용자별 파일 개수를 셀 수 없어, 이미지를 올리기만 하고
 * 건의는 보내지 않는 식으로 저장 공간을 끝없이 쓰거나(다운로드 주소는 누구나 열 수 있다)
 * 파일 호스팅에 쓸 수 있었다. 규칙은 업로드 자격·이름·형식을 좁히고, 이 작업이 남는 파일을 치운다.
 *
 * - 화면(FeedbackForm.tsx)은 이미지를 먼저 올리고 몇 초 뒤 건의 문서를 만든다. 그래서 올라온 지
 *   ORPHAN_GRACE_HOURS 가 지나지 않은 파일은 건드리지 않는다.
 * - 건의 문서가 지워지면 그 이미지도 다음 실행에서 지워진다.
 * - 건의 문서를 하나도 읽지 못하면(쿼리 실패) 아무것도 지우지 않는다 — Storage 삭제는 되돌릴 수 없다.
 */
import { getFirestore } from "firebase-admin/firestore";
import { getStorage } from "firebase-admin/storage";
import { onSchedule } from "firebase-functions/v2/scheduler";

export const FEEDBACK_IMAGE_PREFIX = "feedbacks/";
export const ORPHAN_GRACE_HOURS = 24;
/** 한 번에 지우는 최대 개수 — 판정이 잘못됐을 때 피해를 줄인다 */
export const MAX_DELETES_PER_RUN = 500;

/** Storage 다운로드 URL → 객체 경로. 형식이 아니면 null. */
export function storagePathFromUrl(url: unknown): string | null {
    if (typeof url !== "string") return null;
    try {
        const parsed = new URL(url);
        const m = parsed.pathname.match(/^\/v0\/b\/[^/]+\/o\/([^/]+)$/);
        return m ? decodeURIComponent(m[1]) : null;
    } catch {
        return null;
    }
}

export interface StoredFile {
    name: string;
    timeCreated?: string;
}

/** 지울 파일 이름 목록 — 오래됐고 어느 건의에도 붙지 않은 것만, 최대 MAX_DELETES_PER_RUN 개 */
export function selectOrphanFeedbackImages(
    files: StoredFile[],
    referenced: ReadonlySet<string>,
    now: Date,
): string[] {
    const cutoff = now.getTime() - ORPHAN_GRACE_HOURS * 60 * 60 * 1000;
    return files
        .filter((f) => f.name.startsWith(FEEDBACK_IMAGE_PREFIX) && !f.name.endsWith("/"))
        .filter((f) => !referenced.has(f.name))
        .filter((f) => {
            const created = f.timeCreated ? Date.parse(f.timeCreated) : NaN;
            // 만든 시각을 모르면 남긴다
            return Number.isFinite(created) && created <= cutoff;
        })
        .map((f) => f.name)
        .slice(0, MAX_DELETES_PER_RUN);
}

export const cleanupOrphanFeedbackImages = onSchedule(
    {
        schedule: "15 5 * * *", // 매일 05:15 KST — cleanupCertificateImages(04:45) 뒤
        timeZone: "Asia/Seoul",
        retryCount: 0,
    },
    async function () {
        const db = getFirestore();
        const bucket = getStorage().bucket();

        const feedbackSnap = await db.collection("feedbacks").select("imageUrls").get();
        const referenced = new Set<string>();
        for (const doc of feedbackSnap.docs) {
            const urls = doc.get("imageUrls");
            if (!Array.isArray(urls)) continue;
            for (const url of urls) {
                const path = storagePathFromUrl(url);
                if (path) referenced.add(path);
            }
        }

        const [files] = await bucket.getFiles({ prefix: FEEDBACK_IMAGE_PREFIX });
        const targets = selectOrphanFeedbackImages(
            files.map((f) => ({ name: f.name, timeCreated: f.metadata?.timeCreated as string | undefined })),
            referenced,
            new Date(),
        );

        let deleted = 0;
        for (const name of targets) {
            try {
                await bucket.file(name).delete({ ignoreNotFound: true });
                deleted++;
            } catch (err: unknown) {
                console.error(`[cleanupOrphanFeedbackImages] 삭제 실패: ${name}`, (err as Error).message);
            }
        }
        console.log(
            `[cleanupOrphanFeedbackImages] 파일 ${files.length}개 중 건의에 붙지 않은 ${targets.length}개 대상, ${deleted}개 삭제`
        );
    }
);
