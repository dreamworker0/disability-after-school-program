/**
 * legalConsent — 기관 신청 시 약관·개인정보 동의 검증 회귀 가드
 *
 * 동의 여부는 신청 폼의 제출 버튼 disabled 로만 막혀 있었고 서버로 전달되지도, 저장되지도
 * 않았다(2026-07-29 보완). 개발자도구로 disabled 를 풀거나 callable 을 직접 호출하면
 * 동의 없이 신청이 통과하던 상태였으므로, 서버 검증이 사라지지 않도록 고정한다.
 */
import { checkAgreements } from "../utils/legalConsent";
import { TERMS_VERSION, PRIVACY_VERSION } from "../utils/legalVersions";

const valid = {
    terms: true,
    privacy: true,
    termsVersion: TERMS_VERSION,
    privacyVersion: PRIVACY_VERSION,
};

describe("checkAgreements", () => {
    it("두 동의가 모두 true 이고 버전이 현재 문서와 같으면 통과한다", () => {
        expect(checkAgreements(valid)).toEqual({ ok: true });
    });

    it("payload 에 동의 정보가 아예 없으면 missing 으로 거부한다 (callable 직접 호출 방어)", () => {
        expect(checkAgreements(undefined)).toEqual({ ok: false, reason: "missing" });
        expect(checkAgreements({})).toEqual({ ok: false, reason: "missing" });
    });

    it("한쪽만 동의하면 거부한다", () => {
        expect(checkAgreements({ ...valid, terms: false })).toEqual({ ok: false, reason: "missing" });
        expect(checkAgreements({ ...valid, privacy: false })).toEqual({ ok: false, reason: "missing" });
    });

    it("구버전 문서에 대한 동의는 outdated 로 거부한다 (개정 전 번들을 열어둔 사용자)", () => {
        expect(checkAgreements({ ...valid, termsVersion: "2020-01-01" }))
            .toEqual({ ok: false, reason: "outdated" });
        expect(checkAgreements({ ...valid, privacyVersion: "2020-01-01" }))
            .toEqual({ ok: false, reason: "outdated" });
    });

    it("버전이 누락된 동의도 거부한다 (버전 없는 기록은 증빙이 되지 않는다)", () => {
        expect(checkAgreements({ terms: true, privacy: true }))
            .toEqual({ ok: false, reason: "outdated" });
    });
});
