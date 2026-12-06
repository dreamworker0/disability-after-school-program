import { escapeHtml } from "../utils/escapeHtml";

describe("escapeHtml", () => {
    it("HTML 특수문자 5종을 이스케이프한다", () => {
        expect(escapeHtml(`<a href="x" onclick='y'>A&B</a>`))
            .toBe("&lt;a href=&quot;x&quot; onclick=&#39;y&#39;&gt;A&amp;B&lt;/a&gt;");
    });

    it("한글·일반 문자는 그대로 둔다", () => {
        expect(escapeHtml("행복장애인복지관 (사회복지법인)")).toBe("행복장애인복지관 (사회복지법인)");
    });

    it("이미 이스케이프된 값은 다시 이스케이프한다 (& 를 먼저 처리해도 안전)", () => {
        expect(escapeHtml("&lt;")).toBe("&amp;lt;");
    });

    it.each([[null], [undefined]])("%p 는 빈 문자열", (v) => {
        expect(escapeHtml(v)).toBe("");
    });

    it("숫자는 문자열로 바꾼다", () => {
        expect(escapeHtml(123)).toBe("123");
    });
});
