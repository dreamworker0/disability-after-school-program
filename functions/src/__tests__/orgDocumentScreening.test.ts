/**
 * orgDocumentScreening — 접수 게이트 판정 회귀 가드
 *
 * 신청 화면에 엉뚱한 파일(풍경 사진·신분증)이나 영리법인 서류가 올라오면 접수 자체를 막고,
 * 애매한 서류는 종전대로 접수시켜 superAdmin 이 검토하도록 하는 것이 이 모듈의 계약이다.
 * "명백할 때만 막는다"가 흐려지면 정상 기관이 서비스에 들어올 수 없게 되므로 경계를 고정한다.
 */
import type { OcrResult } from "../utils/orgDocumentOcr";
import {
    isNonProfitDocument,
    nonProfitScore,
    screenOrgDocument,
    shouldBlockApplication,
} from "../utils/orgDocumentScreening";

/** 판정에 필요한 필드만 지정하고 나머지는 기본값으로 채운다 */
function ocr(partial: Partial<OcrResult>): OcrResult {
    return {
        documentType: null,
        uniqueNumber: null,
        extractedName: null,
        nameMatch: false,
        address: null,
        aiVerified: false,
        documentCategory: null,
        entityType: null,
        raw: "",
        ...partial,
    };
}

describe("screenOrgDocument — 접수 차단(reject)", () => {
    it("증빙서류가 아닌 파일(풍경 사진·신분증 등)은 접수를 막는다", () => {
        const result = screenOrgDocument(
            ocr({ documentCategory: "증빙아님", extractedName: "홍길동" }),
            "행복복지관",
        );
        expect(result).toMatchObject({ verdict: "reject", code: "NOT_A_CERTIFICATE" });
        expect(shouldBlockApplication(result)).toBe(true);
    });

    it("글자를 읽을 수 없는 파일은 재업로드를 안내하며 막는다", () => {
        const result = screenOrgDocument(ocr({ documentCategory: "판독불가" }), "행복복지관");
        expect(result).toMatchObject({ verdict: "reject", code: "UNREADABLE" });
    });

    it("사회복지시설 신고증은 인정 서류가 아니므로 막는다 (신청 화면 안내와 동일 기준)", () => {
        const result = screenOrgDocument(
            ocr({
                documentCategory: "사회복지시설신고증",
                documentType: "사회복지시설 신고증",
                extractedName: "행복복지관",
            }),
            "행복복지관",
        );
        expect(result).toMatchObject({ verdict: "reject", code: "NOT_ACCEPTED_TYPE" });
    });

    it("documentCategory 가 비어 있어도 documentType 원문으로 시설 신고증을 잡아낸다", () => {
        const result = screenOrgDocument(
            ocr({ documentType: "사회복지시설신고증", extractedName: "행복복지관" }),
            "행복복지관",
        );
        expect(result.code).toBe("NOT_ACCEPTED_TYPE");
    });

    it("기관명도 번호도 못 읽으면 증빙 구실을 못 하므로 막는다", () => {
        const result = screenOrgDocument(ocr({ documentCategory: "기타서류" }), "행복복지관");
        expect(result).toMatchObject({ verdict: "reject", code: "NO_IDENTIFIERS" });
    });

    it("주식회사 사업자등록증은 영리법인으로 보고 막는다", () => {
        const result = screenOrgDocument(
            ocr({
                documentCategory: "사업자등록증",
                documentType: "사업자등록증",
                uniqueNumber: "123-81-45678",
                extractedName: "주식회사 행복",
                entityType: "영리",
            }),
            "주식회사 행복",
        );
        expect(result).toMatchObject({ verdict: "reject", code: "FOR_PROFIT" });
    });

    it("비영리 신호가 하나도 없는데 모델이 영리로 판단하면 막는다", () => {
        const result = screenOrgDocument(
            ocr({
                documentCategory: "사업자등록증",
                uniqueNumber: "123-05-45678",
                extractedName: "행복상사",
                entityType: "영리",
            }),
            "행복상사",
        );
        expect(result.code).toBe("FOR_PROFIT");
    });
});

describe("screenOrgDocument — 접수 허용", () => {
    it("고유번호증은 비영리 확정으로 통과시킨다", () => {
        const result = screenOrgDocument(
            ocr({
                documentCategory: "고유번호증",
                documentType: "고유번호증",
                uniqueNumber: "123-82-45678",
                extractedName: "행복복지관",
                entityType: "비영리",
            }),
            "행복복지관",
        );
        expect(result).toMatchObject({ verdict: "pass", code: "NONPROFIT_CONFIRMED" });
        expect(shouldBlockApplication(result)).toBe(false);
    });

    it("사단법인 사업자등록증(중간 82)도 비영리로 통과시킨다", () => {
        const result = screenOrgDocument(
            ocr({
                documentCategory: "사업자등록증",
                documentType: "사업자등록증",
                uniqueNumber: "123-82-45678",
                extractedName: "사단법인 행복나눔",
                entityType: "비영리",
            }),
            "사단법인 행복나눔",
        );
        expect(result.verdict).toBe("pass");
    });

    it("기관명이 신청서와 달라도 그것만으로는 막지 않는다 (표기 차이·오타는 사람이 본다)", () => {
        const result = screenOrgDocument(
            ocr({
                documentCategory: "고유번호증",
                documentType: "고유번호증",
                uniqueNumber: "123-82-45678",
                extractedName: "사회복지법인 행복재단",
                nameMatch: false,
            }),
            "행복재단 부설 방과후교실",
        );
        expect(shouldBlockApplication(result)).toBe(false);
    });

    it("비영리인지 애매한 서류는 접수시키고 수동 검토로 넘긴다", () => {
        const result = screenOrgDocument(
            ocr({
                documentCategory: "기타서류",
                documentType: "단체 등록증",
                extractedName: "행복 공부방",
                entityType: "불명",
            }),
            "행복 공부방",
        );
        expect(result).toMatchObject({ verdict: "review", code: "NEEDS_REVIEW" });
        expect(shouldBlockApplication(result)).toBe(false);
    });

    it("모델이 분류를 못 돌려줘도(모두 null) 근거가 있으면 막지 않는다", () => {
        const result = screenOrgDocument(
            ocr({ uniqueNumber: "123-82-45678", extractedName: "행복 공부방" }),
            "행복 공부방",
        );
        expect(shouldBlockApplication(result)).toBe(false);
    });
});

describe("nonProfitScore / isNonProfitDocument — 자동 승인 기준 회귀", () => {
    it("고유번호증은 점수와 무관하게 비영리로 본다", () => {
        expect(isNonProfitDocument("고유번호증", null, null, "행복복지관")).toBe(true);
    });

    it("사회복지 키워드 + 복지관이면 임계값을 넘는다", () => {
        expect(isNonProfitDocument("사업자등록증", null, "사회복지법인 행복복지관", "행복복지관")).toBe(true);
    });

    it("주식회사는 음수 점수로 비영리가 아니다", () => {
        expect(nonProfitScore("123-81-45678", "주식회사 행복", "주식회사 행복")).toBeLessThan(0);
        expect(isNonProfitDocument("사업자등록증", "123-81-45678", "주식회사 행복", "주식회사 행복")).toBe(false);
    });
});
