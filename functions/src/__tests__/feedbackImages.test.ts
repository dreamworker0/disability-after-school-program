/**
 * feedbackImages — 건의 첨부 이미지 안전 읽기 단위 테스트.
 *
 * 고정하는 보장:
 *  - 임의 주소를 네트워크로 받지 않는다 — 이 프로젝트 버킷의 작성자 본인 폴더 객체만 Admin SDK 로 읽는다
 *  - 최대 3장, 이미지 형식만, 장당 5MB 이하
 *  - 부적합·실패 항목은 건너뛰고 나머지는 계속 읽는다
 */
const mockGetMetadata = jest.fn();
const mockDownload = jest.fn();
const mockFile = jest.fn((path: string) => ({
    getMetadata: () => mockGetMetadata(path),
    download: () => mockDownload(path),
}));
jest.mock("firebase-admin/storage", () => ({
    getStorage: () => ({ bucket: () => ({ name: "demo.appspot.com", file: mockFile }) }),
}));

import { feedbackImagePath, loadFeedbackImages, MAX_FEEDBACK_IMAGE_BYTES } from "../utils/feedbackImages";

const BUCKET = "demo.appspot.com";
const url = (path: string, bucket = BUCKET) =>
    `https://firebasestorage.googleapis.com/v0/b/${bucket}/o/${encodeURIComponent(path)}?alt=media&token=t`;

describe("feedbackImagePath", () => {
    it("작성자 본인 폴더의 Storage URL 은 객체 경로로 바꾼다", () => {
        expect(feedbackImagePath(url("feedbacks/u1/1_0.jpg"), "u1", BUCKET)).toBe("feedbacks/u1/1_0.jpg");
        expect(feedbackImagePath(url("feedbacks/ocr-report/u1/a.png"), "u1", BUCKET)).toBe("feedbacks/ocr-report/u1/a.png");
    });

    it.each([
        ["다른 사용자 폴더", url("feedbacks/u2/1_0.jpg")],
        ["다른 버킷", url("feedbacks/u1/1_0.jpg", "other.appspot.com")],
        ["건의 폴더 밖", url("organizations/org-a/uniqueNumberImage.jpg")],
        ["하위 폴더", url("feedbacks/u1/sub/x.jpg")],
        ["상위 이동", url("feedbacks/u1/../u2/x.jpg")],
        ["폴더 자체", url("feedbacks/u1/")],
        ["임의 외부 주소", "https://evil.example/x.jpg"],
        ["내부 메타데이터 주소", "http://metadata.google.internal/computeMetadata/v1/"],
        ["http", url("feedbacks/u1/1_0.jpg").replace("https:", "http:")],
        ["호스트 위장", "https://firebasestorage.googleapis.com.evil.example/v0/b/demo.appspot.com/o/feedbacks%2Fu1%2Fx.jpg"],
        ["깨진 URL", "not a url"],
        ["문자열 아님", 123],
    ])("%s 는 거부한다", (_label, value) => {
        expect(feedbackImagePath(value, "u1", BUCKET)).toBeNull();
    });

    it("작성자 uid 가 없으면 거부한다", () => {
        expect(feedbackImagePath(url("feedbacks//x.jpg"), "", BUCKET)).toBeNull();
    });
});

describe("loadFeedbackImages", () => {
    beforeEach(() => {
        jest.clearAllMocks();
        mockGetMetadata.mockResolvedValue([{ size: "1024", contentType: "image/jpeg" }]);
        mockDownload.mockImplementation(async (path: string) => [Buffer.from(`bytes:${path}`)]);
        jest.spyOn(console, "warn").mockImplementation(() => undefined);
    });

    it("허용된 이미지를 base64 inlineData 로 돌려준다", async () => {
        const images = await loadFeedbackImages([url("feedbacks/u1/a.jpg")], "u1", "t");
        expect(images).toEqual([{ data: Buffer.from("bytes:feedbacks/u1/a.jpg").toString("base64"), mimeType: "image/jpeg" }]);
    });

    it("허용되지 않은 주소는 Storage 에도 접근하지 않고 건너뛴다", async () => {
        const images = await loadFeedbackImages(["https://evil.example/x.jpg", url("feedbacks/u2/a.jpg")], "u1", "t");
        expect(images).toEqual([]);
        expect(mockFile).not.toHaveBeenCalled();
    });

    it("최대 3장까지만 읽는다", async () => {
        const urls = [1, 2, 3, 4, 5].map((i) => url(`feedbacks/u1/${i}.jpg`));
        const images = await loadFeedbackImages(urls, "u1", "t");
        expect(images).toHaveLength(3);
        expect(mockDownload).toHaveBeenCalledTimes(3);
    });

    it("부적합 항목은 3장 한도에 세지 않는다", async () => {
        const urls = ["https://evil.example/1.jpg", ...[1, 2, 3].map((i) => url(`feedbacks/u1/${i}.jpg`))];
        expect(await loadFeedbackImages(urls, "u1", "t")).toHaveLength(3);
    });

    it.each([
        ["이미지가 아닌 형식", { size: "1024", contentType: "application/pdf" }],
        ["5MB 초과", { size: String(MAX_FEEDBACK_IMAGE_BYTES + 1), contentType: "image/png" }],
        ["크기 0", { size: "0", contentType: "image/png" }],
    ])("%s 는 내려받지 않는다", async (_label, meta) => {
        mockGetMetadata.mockResolvedValue([meta]);
        expect(await loadFeedbackImages([url("feedbacks/u1/a.jpg")], "u1", "t")).toEqual([]);
        expect(mockDownload).not.toHaveBeenCalled();
    });

    it("한 장이 실패해도 나머지는 읽는다", async () => {
        mockDownload.mockRejectedValueOnce(new Error("not found"));
        const images = await loadFeedbackImages([url("feedbacks/u1/a.jpg"), url("feedbacks/u1/b.jpg")], "u1", "t");
        expect(images).toHaveLength(1);
    });

    it.each([[undefined], [null], ["x"], [[]]])("배열이 아니거나 비었으면 빈 결과 (%p)", async (v) => {
        expect(await loadFeedbackImages(v, "u1", "t")).toEqual([]);
    });
});
