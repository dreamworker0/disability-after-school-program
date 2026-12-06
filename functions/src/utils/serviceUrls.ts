/**
 * serviceUrls — 서비스 공개 URL / 허용 Origin 단일 출처
 *
 * 프로젝트 ID를 소스에 하드코딩하지 않는다. 이 코드베이스는 주간활동 리포에서
 * 분기했고, 과거에 URL이 8개 파일에 흩어져 박혀 있었다. 그 상태로 분기하면
 * 분기본이 원본(주간활동) 프로젝트를 계속 가리켜 알림·이메일·CORS가 엉뚱한
 * 서비스로 향한다. 런타임 프로젝트 ID에서 파생시켜 이 사고를 구조적으로 막는다.
 *
 * - Cloud Functions 런타임은 GCLOUD_PROJECT를 자동으로 주입한다.
 * - 커스텀 도메인을 쓰게 되면 SERVICE_BASE_URL 환경변수로 덮어쓴다.
 */

/** 런타임 프로젝트 ID (에뮬레이터·테스트 환경 포함) */
function getProjectId(): string {
    return (
        process.env.GCLOUD_PROJECT ||
        process.env.GOOGLE_CLOUD_PROJECT ||
        process.env.FIREBASE_PROJECT_ID ||
        ""
    );
}

/**
 * 사용자에게 노출되는 서비스 기본 URL (알림 클릭 링크, 이메일·알림톡 본문 등).
 * 커스텀 도메인 사용 시 SERVICE_BASE_URL 로 덮어쓴다.
 */
export function getServiceUrl(): string {
    const override = process.env.SERVICE_BASE_URL;
    if (override) return override.replace(/\/+$/, "");
    return `https://${getProjectId()}.web.app`;
}

/**
 * 브라우저에서 직접 호출되는 HTTP 함수의 CORS 허용 Origin.
 * Firebase Hosting은 web.app / firebaseapp.com 두 도메인을 모두 서빙한다.
 */
export function getAllowedOrigins(): string[] {
    const projectId = getProjectId();
    const origins = [
        `https://${projectId}.web.app`,
        `https://${projectId}.firebaseapp.com`,
    ];

    const override = process.env.SERVICE_BASE_URL;
    if (override) {
        const normalized = override.replace(/\/+$/, "");
        if (!origins.includes(normalized)) origins.unshift(normalized);
    }

    return origins;
}
