/**
 * escapeHtml — HTML 이메일 본문에 넣는 값의 이스케이프
 *
 * 기관명·신청자명·이메일·연락처는 로그인 전 신청 폼(submitOrgApplication)에서 들어온
 * 신뢰할 수 없는 값이다. 이스케이프 없이 HTML 메일에 넣으면 신청자가 기관명에 링크·버튼을
 * 심어 **서비스 공식 발신 주소로 나가는 메일**(슈퍼관리자 알림 등)을 피싱에 쓸 수 있다.
 * HTML 템플릿 리터럴에 사용자 입력을 넣을 때는 항상 이 함수를 거친다.
 */
const HTML_ESCAPES: Record<string, string> = {
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
};

export function escapeHtml(value: unknown): string {
    return String(value ?? "").replace(/[&<>"']/g, (ch) => HTML_ESCAPES[ch]);
}
