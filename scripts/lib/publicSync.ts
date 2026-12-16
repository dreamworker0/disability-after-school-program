/**
 * 공개 저장소 동기화(scripts/sync-public-repo.ts)의 순수 판정 로직.
 *
 * 비공개 개발 저장소의 커밋 이력에는 실제 이용자 실명·장애 유형이 담긴 엑셀과 운영 DB 백업이
 * 남아 있다(2026-12 삭제, docs/방과후-분기-체크리스트.md §4). 그래서 공개는 이력 없는
 * 스냅샷 저장소로만 하고, 올리기 전에 이 모듈로 두 번 거른다.
 *   1. 제외: 실데이터가 담기기 쉬운 형식·경로는 내용과 상관없이 공개본에서 뺀다.
 *   2. 검사: 남은 텍스트 파일에 비밀키·주민등록번호·실제 전화번호가 있으면 동기화를 멈춘다.
 * 실명은 패턴으로 잡을 수 없으므로 1번(형식 차단)이 주 방어선이다.
 */

export interface ExcludeRule {
    pattern: RegExp;
    reason: string;
}

/** 공개본에서 항상 빼는 경로. 경로는 저장소 루트 기준 슬래시(/) 구분이다. */
export const EXCLUDE_RULES: readonly ExcludeRule[] = [
    { pattern: /\.(xlsx|xlsm|xls|csv|tsv|numbers|ods)$/i, reason: '표 파일 — 실제 이용자 기록이 담기기 쉽다' },
    { pattern: /\.(hwp|hwpx|docx?|pdf)$/i, reason: '문서 파일 — 실제 기관 서류가 담기기 쉽다' },
    { pattern: /(^|\/)backups\//, reason: '운영 데이터 백업' },
    { pattern: /(^|\/)\.env(\.[^/]*)?$/, reason: '환경변수 파일' },
    { pattern: /(^|\/)(serviceAccount[^/]*\.json|google-services\.json|GoogleService-Info\.plist)$/i, reason: '서비스 계정·앱 자격증명 파일' },
    { pattern: /\.(pem|key|p12|pfx|jks|keystore)$/i, reason: '키·인증서 파일' },
];

/** 제외 규칙의 예외 — 값이 비어 있는 예시 파일은 공개해도 된다. */
const EXCLUDE_EXCEPTIONS: readonly RegExp[] = [/(^|\/)\.env(\.[^/]*)?\.example$/];

/** 제외 대상이면 그 이유를, 아니면 null 을 돌려준다. */
export function excludeReason(path: string): string | null {
    if (EXCLUDE_EXCEPTIONS.some((re) => re.test(path))) return null;
    return EXCLUDE_RULES.find((rule) => rule.pattern.test(path))?.reason ?? null;
}

export interface Finding {
    path: string;
    line: number;
    kind: string;
    /** 값 자체는 로그에 남기지 않도록 앞부분만 남긴 미리보기 */
    preview: string;
}

interface ContentRule {
    kind: string;
    pattern: RegExp;
    /** true 를 돌려주면 이 일치는 문제 아님(더미 값 등) */
    allow?: (match: string) => boolean;
}

/** 테스트·예시 코드에 쓰는 더미 휴대전화 번호. 숫자만 남겨 비교한다. */
const DUMMY_PHONE_DIGITS = new Set(['01012345678', '01000000000', '01099999999', '01011111111']);

function isDummyPhone(match: string): boolean {
    const digits = match.replace(/\D/g, '');
    if (DUMMY_PHONE_DIGITS.has(digits)) return true;
    // 앞자리(010·011·016·017·018·019)와 상관없이 1234-5678 / 123-4567 은 예시 번호로 본다
    if (/^01[016789](?:12345678|1234567)$/.test(digits)) return true;
    // 010 뒤 8자리가 한 숫자의 반복(01022222222 등)이면 더미로 본다
    return /^01[016789](\d)\1{6,7}$/.test(digits);
}

/** grep 예시처럼 패턴 이름만 문서에 적은 경우를 걸러내기 위해, 실제 값 모양일 때만 잡는다. */
const CONTENT_RULES: readonly ContentRule[] = [
    { kind: '개인키', pattern: /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/ },
    { kind: '서비스 계정 키', pattern: /"private_key"\s*:\s*"-----BEGIN/ },
    { kind: 'Google API 키', pattern: /AIza[0-9A-Za-z_-]{35}/ },
    { kind: 'OpenAI 키', pattern: /\bsk-[A-Za-z0-9]{32,}/ },
    { kind: 'GitHub 토큰', pattern: /\b(?:ghp|gho|ghs|ghu)_[A-Za-z0-9]{36}\b|\bgithub_pat_[A-Za-z0-9_]{40,}/ },
    { kind: 'Slack 토큰', pattern: /\bxox[abps]-[A-Za-z0-9-]{10,}/ },
    { kind: 'AWS 액세스 키', pattern: /\bAKIA[0-9A-Z]{16}\b/ },
    { kind: '주민등록번호', pattern: /\b\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])-[1-8]\d{6}\b/ },
    {
        kind: '휴대전화 번호',
        pattern: /(?<!\d)01[016789][-. ]?\d{3,4}[-. ]?\d{4}(?!\d)/,
        allow: isDummyPhone,
    },
];

function preview(match: string): string {
    return match.length <= 8 ? `${match.slice(0, 3)}…` : `${match.slice(0, 6)}…`;
}

/** 텍스트 파일 내용에서 공개하면 안 되는 값을 찾는다. 이진 파일은 호출하지 않는다. */
export function scanContent(path: string, text: string): Finding[] {
    const findings: Finding[] = [];
    const lines = text.split(/\r?\n/);
    lines.forEach((lineText, index) => {
        for (const rule of CONTENT_RULES) {
            const global = new RegExp(rule.pattern.source, `${rule.pattern.flags.replace('g', '')}g`);
            for (const m of lineText.matchAll(global)) {
                if (rule.allow?.(m[0])) continue;
                findings.push({ path, line: index + 1, kind: rule.kind, preview: preview(m[0]) });
            }
        }
    });
    return findings;
}

/** NUL 바이트가 앞부분에 있으면 이진 파일로 본다(git 과 같은 기준). */
export function isBinary(buffer: Uint8Array): boolean {
    const head = buffer.subarray(0, 8000);
    return head.includes(0);
}
