/**
 * maskPii — 개인정보 마스킹 헬퍼
 *
 * 외부로 나가거나 장기 보존되는 채널(Discord 웹훅, Cloud Logging 등)에
 * 이름·전화번호·이메일을 평문으로 남기지 않기 위한 공용 유틸.
 *
 * 사용 원칙:
 * - 운영자가 실제로 조치할 때 필요한 전체 정보는 관리자 대시보드/운영자 이메일에서 확인한다.
 *   외부 채널 알림은 "무엇이 일어났는지"만 알리면 충분하므로 항상 마스킹한다.
 * - 값이 없을 때의 대체 문구("이름 없음" 등)는 개인정보가 아니므로 마스킹 대상이 아니다.
 *   호출부에서 `value ? maskName(value) : "이름 없음"` 형태로 분기할 것.
 */

/** 010-1234-5678 → 010****78 */
export function maskPhone(phone: string): string {
    const clean = phone.replace(/[^0-9]/g, "");
    return clean.length >= 7 ? `${clean.slice(0, 3)}****${clean.slice(-2)}` : "***";
}

/**
 * jwblue@sasw.or.kr → jw***@sasw.or.kr
 * 로컬 파트 길이를 노출하지 않도록 마스킹 길이는 항상 고정한다.
 */
export function maskEmail(email: string): string {
    const at = email.lastIndexOf("@");
    // @ 가 없으면 이메일 형식이 아니므로 전체를 가린다 (형식 가정 실패 시 안전한 쪽으로).
    if (at <= 0) return "***";

    const local = email.slice(0, at);
    const domain = email.slice(at + 1);
    if (!domain) return "***";

    const head = local.slice(0, 2);
    return `${head}***@${domain}`;
}

/**
 * 김종원 → 김*원, 김민 → 김*, 남궁민수 → 남**수
 * 처음과 끝 글자만 남기고 가운데를 가리는 통상적인 방식.
 */
export function maskName(name: string): string {
    const trimmed = name.trim();
    if (trimmed.length <= 1) return "*";
    if (trimmed.length === 2) return `${trimmed[0]}*`;
    return `${trimmed[0]}${"*".repeat(trimmed.length - 2)}${trimmed.slice(-1)}`;
}
