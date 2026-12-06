/**
 * orgDocumentScreening — 기관 증빙서류 판별 로직 (접수 게이트 + 자동승인 공용)
 *
 * 이 모듈은 순수 함수만 담는다(외부 I/O 없음). OCR 추출 결과를 받아
 *   1) 접수 자체를 막을지 (submitOrgApplication 의 사전 게이트)
 *   2) 자동 승인 조건인 '비영리 서류'인지 (autoApproveOrgApplication)
 * 두 판단을 같은 기준으로 내리도록 한 곳에 모았다.
 *
 * ⚠️ 판정 철학 — **명백할 때만 막는다(fail-open)**
 *   AI 판별은 흐린 사진·특이 서식에서 틀릴 수 있고, 접수를 막으면 정상 기관이
 *   서비스에 들어올 방법이 사라진다. 그래서 세 갈래로 나눈다.
 *     - reject : 누가 봐도 증빙이 아닌 것(다른 사진·판독불가·영리법인 서류) → 접수 차단
 *     - review : 애매한 것 → 접수 O, status:"pending" 으로 superAdmin 수동 검토
 *     - pass   : 비영리 확정 → 접수 O (자동 승인 후보)
 *   OCR 호출 자체가 실패하면 screening 을 건너뛰고 접수시킨다(차단하지 않는다).
 *
 * 애매한 건까지 모두 막고 싶으면 `BLOCK_UNDETERMINED` 를 true 로 바꾸면 된다
 * (반려 문의가 늘어나는 대신 수동 검토가 줄어드는 트레이드오프).
 */
import type { DocumentCategory, EntityType, OcrResult } from "./orgDocumentOcr";

/** 접수 판정 결과 */
export type ScreeningVerdict = "pass" | "review" | "reject";

/** 판정 사유 코드 — 클라이언트가 안내 문구를 고르는 데 쓴다 */
export type ScreeningCode =
    | "NONPROFIT_CONFIRMED" // 비영리 증빙 확인됨
    | "NEEDS_REVIEW"        // 판단 애매 → 수동 검토
    | "UNREADABLE"          // 글자를 읽을 수 없음
    | "NOT_A_CERTIFICATE"   // 증빙서류가 아닌 파일
    | "NOT_ACCEPTED_TYPE"   // 인정하지 않는 서류 종류(사회복지시설 신고증 등)
    | "NO_IDENTIFIERS"      // 기관명·고유번호를 하나도 못 읽음
    | "FOR_PROFIT";         // 영리법인 서류

export interface ScreeningResult {
    verdict: ScreeningVerdict;
    code: ScreeningCode;
    /** 신청자에게 그대로 보여줄 안내 문구 */
    message: string;
}

/**
 * 애매한 서류(review)까지 접수 차단할지 여부.
 * false = 명백한 오제출만 차단(기본값), true = 비영리로 확정되지 않으면 모두 차단.
 */
export const BLOCK_UNDETERMINED = false;

/** 비영리 확정 임계값 */
export const NONPROFIT_SCORE_THRESHOLD = 50;
/** 영리 확정 임계값 — 이 값 이하면 접수 차단 */
export const FOR_PROFIT_SCORE_THRESHOLD = -30;

/**
 * 기관명·번호에서 비영리 신호를 점수화한다.
 * 사업자등록번호 중간 2자리: 82=비영리법인·국가기관, 81/80=영리법인.
 */
export function nonProfitScore(
    uniqueNumber: string | null,
    extractedName: string | null,
    orgName: string,
): number {
    let score = 0;
    if (uniqueNumber) {
        const mid = uniqueNumber.match(/\d{3}-(\d{2})-\d{5}/)?.[1];
        if (mid === "82") score += 40;
        else if (mid === "81") score -= 40;
        else if (mid === "80") score -= 30;
    }
    const name = `${extractedName || ""} ${orgName || ""}`.toLowerCase();
    if (name.includes("사회복지법인")) score += 50;
    else if (name.includes("사회복지")) score += 40;
    if (name.includes("사단법인") || name.includes("재단법인")) score += 30;
    if (name.includes("비영리")) score += 30;
    if (name.includes("사회적협동조합")) score += 40;
    else if (name.includes("협동조합")) score += 20;
    if (name.includes("복지관") || name.includes("복지센터")) score += 20;
    if (name.includes("주식회사") || name.includes("(주)")) score -= 50;
    if (name.includes("유한회사") || name.includes("유한책임")) score -= 40;
    return score;
}

/**
 * 비영리 서류 여부 판별 (엄격). 고유번호증은 비영리 확정, 그 외 서류는
 * 사업자번호 중간 2자리 + 기관명 키워드 점수가 임계값 이상일 때만 비영리로 본다.
 * 영리(주식회사 등)는 점수가 낮아 자동 승인되지 않는다.
 */
export function isNonProfitDocument(
    documentType: string | null,
    uniqueNumber: string | null,
    extractedName: string | null,
    orgName: string,
): boolean {
    const docType = (documentType || "").replace(/\s+/g, "");
    if (docType.includes("고유번호")) return true;
    return nonProfitScore(uniqueNumber, extractedName, orgName) >= NONPROFIT_SCORE_THRESHOLD;
}

/** documentType 문자열에서 서류 종류를 보정한다 (모델이 category 를 비워 보낸 경우 대비) */
function inferCategory(documentType: string | null, category: DocumentCategory | null): DocumentCategory | null {
    if (category) return category;
    const t = (documentType || "").replace(/\s+/g, "");
    if (!t) return null;
    if (t.includes("고유번호")) return "고유번호증";
    if (t.includes("사업자등록")) return "사업자등록증";
    if (t.includes("등기")) return "법인등기부등본";
    if (t.includes("비영리민간단체")) return "비영리민간단체등록증";
    if (t.includes("시설") && t.includes("신고")) return "사회복지시설신고증";
    return null;
}

/**
 * 접수 가능 여부 판정. OCR 결과 하나로 세 갈래(pass/review/reject)를 결정한다.
 *
 * @param ocr analyzeOrgDocument 결과
 * @param orgName 신청서에 적은 기관명 (키워드 점수에 함께 반영)
 */
export function screenOrgDocument(ocr: OcrResult, orgName: string): ScreeningResult {
    const category = inferCategory(ocr.documentType, ocr.documentCategory);
    const entity: EntityType | null = ocr.entityType;
    const score = nonProfitScore(ocr.uniqueNumber, ocr.extractedName, orgName);

    // 1. 글자를 읽지 못함 — 재촬영하면 되는 문제라 안내와 함께 되돌려보낸다.
    if (category === "판독불가") {
        return {
            verdict: "reject",
            code: "UNREADABLE",
            message: "업로드한 파일에서 글자를 읽을 수 없습니다. 서류 전체가 잘리지 않게, 밝은 곳에서 찍은 사진이나 PDF 원본으로 다시 올려주세요.",
        };
    }

    // 2. 증빙서류 자체가 아님 (풍경 사진, 신분증, 빈 문서 등)
    if (category === "증빙아님") {
        return {
            verdict: "reject",
            code: "NOT_A_CERTIFICATE",
            message: "고유번호증·사업자등록증으로 보이지 않는 파일입니다. 기관의 비영리 증빙서류를 올려주세요.",
        };
    }

    // 3. 서류이긴 하나 인정하지 않는 종류 — 신청 화면 안내와 같은 기준.
    if (category === "사회복지시설신고증") {
        return {
            verdict: "reject",
            code: "NOT_ACCEPTED_TYPE",
            message: "사회복지시설 신고증은 비영리 증빙서류로 인정되지 않습니다. 고유번호증 또는 사업자등록증을 올려주세요.",
        };
    }

    // 4. 기관명도 번호도 못 읽었으면 증빙 구실을 못 한다.
    if (!ocr.uniqueNumber && !ocr.extractedName) {
        return {
            verdict: "reject",
            code: "NO_IDENTIFIERS",
            message: "서류에서 기관명과 고유번호(사업자등록번호)를 찾지 못했습니다. 번호와 기관명이 모두 보이도록 다시 올려주세요.",
        };
    }

    // 5. 명백한 영리법인 — 키워드/번호가 영리를 가리키거나, 모델이 영리로 보고 비영리 신호가 전혀 없을 때.
    if (score <= FOR_PROFIT_SCORE_THRESHOLD || (entity === "영리" && score <= 0)) {
        return {
            verdict: "reject",
            code: "FOR_PROFIT",
            message: "영리법인(주식회사 등) 서류로 확인되어 접수할 수 없습니다. 이 서비스는 비영리 기관 전용입니다.",
        };
    }

    // 6. 비영리 확정
    if (isNonProfitDocument(ocr.documentType, ocr.uniqueNumber, ocr.extractedName, orgName)) {
        return { verdict: "pass", code: "NONPROFIT_CONFIRMED", message: "비영리 증빙서류로 확인되었습니다." };
    }

    // 7. 나머지는 사람이 본다 — 여기서 막으면 정상 기관이 들어올 길이 없다.
    return {
        verdict: "review",
        code: "NEEDS_REVIEW",
        message: "서류만으로 비영리 여부를 확정하지 못했습니다. 담당자가 직접 확인합니다.",
    };
}

/** 이 판정으로 접수를 막아야 하는가 */
export function shouldBlockApplication(result: ScreeningResult): boolean {
    if (result.verdict === "reject") return true;
    return BLOCK_UNDETERMINED && result.verdict === "review";
}
