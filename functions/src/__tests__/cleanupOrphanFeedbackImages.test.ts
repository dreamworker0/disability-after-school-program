/**
 * cleanupOrphanFeedbackImages — 건의에 붙지 않은 첨부 이미지 판정 (2026-12 보안 점검)
 */
import {
    MAX_DELETES_PER_RUN,
    selectOrphanFeedbackImages,
    storagePathFromUrl,
} from "../scheduler/cleanupOrphanFeedbackImages";

const NOW = new Date("2026-12-13T00:00:00Z");
const hoursAgo = (h: number) => new Date(NOW.getTime() - h * 3600 * 1000).toISOString();

describe("storagePathFromUrl", () => {
    it("다운로드 URL 에서 객체 경로를 꺼낸다", () => {
        expect(
            storagePathFromUrl(
                "https://firebasestorage.googleapis.com/v0/b/demo.appspot.com/o/feedbacks%2Fu1%2F1727000000000_0.jpg?alt=media&token=t"
            )
        ).toBe("feedbacks/u1/1727000000000_0.jpg");
    });

    it("형식이 아니면 null", () => {
        expect(storagePathFromUrl("not a url")).toBeNull();
        expect(storagePathFromUrl(123)).toBeNull();
        expect(storagePathFromUrl("https://example.com/a.jpg")).toBeNull();
    });
});

describe("selectOrphanFeedbackImages", () => {
    it("24시간 지났고 어느 건의에도 붙지 않은 파일만 고른다", () => {
        const files = [
            { name: "feedbacks/u1/old_orphan.jpg", timeCreated: hoursAgo(48) },
            { name: "feedbacks/u1/old_used.jpg", timeCreated: hoursAgo(48) },
            { name: "feedbacks/u1/new_orphan.jpg", timeCreated: hoursAgo(1) },
            { name: "feedbacks/u1/no_time.jpg" },
            { name: "organizations/o1/uniqueNumberImage.jpg", timeCreated: hoursAgo(48) },
        ];
        const referenced = new Set(["feedbacks/u1/old_used.jpg"]);

        expect(selectOrphanFeedbackImages(files, referenced, NOW)).toEqual(["feedbacks/u1/old_orphan.jpg"]);
    });

    it(`한 번에 ${MAX_DELETES_PER_RUN}개까지만 고른다`, () => {
        const files = Array.from({ length: MAX_DELETES_PER_RUN + 10 }, (_, i) => ({
            name: `feedbacks/u1/${i}.jpg`,
            timeCreated: hoursAgo(48),
        }));
        expect(selectOrphanFeedbackImages(files, new Set(), NOW)).toHaveLength(MAX_DELETES_PER_RUN);
    });
});
