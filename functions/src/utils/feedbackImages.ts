/**
 * feedbackImages — 건의(feedbacks) 첨부 이미지를 AI 초안 생성용으로 안전하게 읽는다.
 *
 * feedbacks 문서의 imageUrls 는 클라이언트가 쓰는 값이라(firestore.rules 는 필드 이름만 제한),
 * 그대로 fetch 하면 서버가 임의 주소로 요청을 보내고(SSRF) 크기 제한 없는 응답을 메모리에 올린다.
 * 그래서 URL 을 네트워크로 받지 않고:
 *   1. Firebase Storage 다운로드 URL 형식이고 **이 프로젝트 기본 버킷**인지 확인한 뒤
 *   2. 객체 경로가 **작성자 본인 폴더**(feedbacks/{authorUid}/ — storage.rules 업로드 경로와 동일)인지 확인하고
 *   3. Admin SDK 로 메타데이터(크기·형식)를 먼저 검사한 다음 내려받는다.
 * 조건에 맞지 않는 항목은 조용히 건너뛴다 — 이미지는 초안 품질 보조일 뿐이다.
 */
import { getStorage } from "firebase-admin/storage";

export const MAX_FEEDBACK_IMAGES = 3;
export const MAX_FEEDBACK_IMAGE_BYTES = 5 * 1024 * 1024; // storage.rules 업로드 한도와 동일

export interface InlineImage {
    data: string; // base64
    mimeType: string;
}

/**
 * Storage 다운로드 URL → 허용된 객체 경로. 허용되지 않으면 null.
 * 예: https://firebasestorage.googleapis.com/v0/b/<bucket>/o/feedbacks%2F<uid>%2F1_0.jpg?alt=media&token=..
 */
export function feedbackImagePath(url: unknown, authorUid: string, bucketName: string): string | null {
    if (typeof url !== "string" || !authorUid) return null;
    let parsed: URL;
    try {
        parsed = new URL(url);
    } catch {
        return null;
    }
    if (parsed.protocol !== "https:" || parsed.hostname !== "firebasestorage.googleapis.com") return null;

    const m = parsed.pathname.match(/^\/v0\/b\/([^/]+)\/o\/([^/]+)$/);
    if (!m || m[1] !== bucketName) return null;

    let path: string;
    try {
        path = decodeURIComponent(m[2]);
    } catch {
        return null;
    }
    const allowed = [`feedbacks/${authorUid}/`, `feedbacks/ocr-report/${authorUid}/`];
    const prefix = allowed.find((p) => path.startsWith(p));
    if (!prefix) return null;
    const fileName = path.slice(prefix.length);
    // 하위 폴더·상위 이동 금지 — 파일 이름 한 단계만
    if (!fileName || fileName.includes("/") || fileName.includes("..")) return null;
    return path;
}

/** 허용된 첨부 이미지만 최대 MAX_FEEDBACK_IMAGES 장 읽어 Gemini inlineData 형태로 돌려준다. */
export async function loadFeedbackImages(
    imageUrls: unknown,
    authorUid: string,
    logTag: string
): Promise<InlineImage[]> {
    if (!Array.isArray(imageUrls) || imageUrls.length === 0) return [];

    const bucket = getStorage().bucket();
    const images: InlineImage[] = [];

    for (const url of imageUrls) {
        if (images.length >= MAX_FEEDBACK_IMAGES) break;
        const path = feedbackImagePath(url, authorUid, bucket.name);
        if (!path) {
            console.warn(`[${logTag}] 허용되지 않은 첨부 이미지 주소 — 건너뜀`);
            continue;
        }
        try {
            const file = bucket.file(path);
            const [meta] = await file.getMetadata();
            const size = Number(meta.size ?? 0);
            const mimeType = String(meta.contentType ?? "");
            if (!mimeType.startsWith("image/") || size <= 0 || size > MAX_FEEDBACK_IMAGE_BYTES) {
                console.warn(`[${logTag}] 첨부 이미지 형식·크기 부적합 — 건너뜀 (${mimeType}, ${size}B)`);
                continue;
            }
            const [buffer] = await file.download();
            images.push({ data: buffer.toString("base64"), mimeType });
        } catch (err) {
            console.warn(`[${logTag}] 첨부 이미지 읽기 실패 — 건너뜀:`, (err as Error).message);
        }
    }
    return images;
}
