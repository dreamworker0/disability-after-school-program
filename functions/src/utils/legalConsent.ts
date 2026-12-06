/**
 * legalConsent — 약관·개인정보 동의 payload 검증 (순수 함수)
 *
 * 호출부(submitOrgApplication)에서 HttpsError 로 감싸기 쉽도록, 여기서는 firebase 의존 없이
 * 판정 결과만 돌려준다. 덕분에 에뮬레이터 없이 단위 테스트로 고정할 수 있다.
 */
import { TERMS_VERSION, PRIVACY_VERSION } from "./legalVersions";

export interface AgreementsInput {
    terms?: boolean;
    privacy?: boolean;
    termsVersion?: string;
    privacyVersion?: string;
}

export type ConsentCheck =
    /** 두 동의 모두 true 이고 버전이 현재 문서와 일치 */
    | { ok: true }
    /** 동의 자체가 없거나 false — 클라이언트 버튼 disabled 를 우회한 경우 포함 */
    | { ok: false; reason: "missing" }
    /** 동의는 했으나 구버전 문서 기준 — 개정 전 번들을 열어둔 사용자 */
    | { ok: false; reason: "outdated" };

export function checkAgreements(agreements: AgreementsInput | undefined): ConsentCheck {
    if (!agreements?.terms || !agreements?.privacy) {
        return { ok: false, reason: "missing" };
    }
    if (agreements.termsVersion !== TERMS_VERSION || agreements.privacyVersion !== PRIVACY_VERSION) {
        return { ok: false, reason: "outdated" };
    }
    return { ok: true };
}
