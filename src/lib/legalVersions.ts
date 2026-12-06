/**
 * legalVersions — 이용약관·개인정보 처리방침의 시행일(= 버전 식별자) 단일 출처
 *
 * 동의 기록은 "누가·언제" 뿐 아니라 **"어느 버전의 문서에"** 동의했는지가 함께 남아야
 * 증빙이 된다. 문서를 개정하면서 이 상수를 갱신하지 않으면 화면에 보인 내용과 저장된
 * 버전이 어긋나므로, 약관/처리방침 화면의 시행일 표기도 반드시 이 상수에서 렌더한다.
 *
 * ⚠️ 이 파일은 `functions/` 빌드 시 `functions/src/utils/legalVersions.ts` 로 복사된다
 *    (functions/package.json 의 prebuild). 서버가 클라이언트가 보낸 버전을 검증할 때 쓴다.
 *    따라서 **외부 모듈을 import 하면 안 된다** — faqData.ts 와 같은 제약.
 *
 * 개정 절차:
 *   1. 해당 문서 컴포넌트(TermsPage/PrivacyPage) 본문 수정
 *   2. 여기의 상수를 새 시행일로 갱신
 *   3. 배포. 이후 신청분부터 새 버전으로 기록된다 (기존 기록은 그대로 보존)
 */

/** 이용약관 시행일 — src/components/auth/TermsPage.tsx */
export const TERMS_VERSION = '2026-02-01';

/** 개인정보 처리방침 시행일 — src/components/auth/PrivacyPage.tsx */
export const PRIVACY_VERSION = '2026-08-05';

/** 'YYYY-MM-DD' → '2026년 8월 5일' (문서 상단 시행일 표기용) */
export function formatLegalVersion(version: string): string {
    const [y, m, d] = version.split('-');
    if (!y || !m || !d) return version;
    return `${y}년 ${Number(m)}월 ${Number(d)}일`;
}
