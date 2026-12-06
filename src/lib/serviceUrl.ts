/**
 * serviceUrl — 서비스 공개 URL 단일 출처 (프론트엔드)
 *
 * 프로젝트 ID를 소스에 하드코딩하지 않는다. 이 코드베이스는 주간활동 리포에서
 * 분기했고, 과거에 초대 링크·SEO URL이 4개 파일에 박혀 있었다. 그 상태로 분기하면
 * 방과후 앱이 주간활동 도메인으로 초대 링크를 만들어 배포된다.
 *
 * 대응 Cloud Functions 쪽 모듈: functions/src/utils/serviceUrls.ts
 */

/**
 * 정규(canonical) 서비스 URL — SEO canonical·OG 태그처럼 "대표 주소"가 필요한 곳.
 * 커스텀 도메인을 쓰면 VITE_SERVICE_BASE_URL 로 덮어쓴다.
 */
export const SERVICE_BASE_URL: string = (() => {
    const override = import.meta.env.VITE_SERVICE_BASE_URL as string | undefined;
    if (override) return override.replace(/\/+$/, '');

    const projectId = import.meta.env.VITE_FIREBASE_PROJECT_ID as string | undefined;
    return projectId ? `https://${projectId}.web.app` : '';
})();

/**
 * 사용자가 실제로 접속해 있는 주소 — 초대 링크처럼 "지금 이 환경에서 열리는
 * 링크"를 만들어야 하는 곳. 커스텀 도메인·프리뷰 채널·로컬에서 모두 맞는 값이 나온다.
 */
export function getAppOrigin(): string {
    if (typeof window !== 'undefined' && window.location?.origin) {
        return window.location.origin;
    }
    return SERVICE_BASE_URL;
}

/** 직원 초대 링크 (?code=초대코드) */
export function buildInviteLink(inviteCode: string): string {
    return `${getAppOrigin()}?code=${inviteCode}`;
}
