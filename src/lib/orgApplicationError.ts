/**
 * orgApplicationError — 기관 신청(submitOrgApplication) 실패 사유를 사용자 문구로 옮긴다.
 *
 * 서버는 증빙서류가 비영리 증빙으로 인정되지 않으면 `failed-precondition` 과 함께
 * `details.code`(UNREADABLE / NOT_A_CERTIFICATE / …)를 돌려준다. 이 경우에는 서버가 만든
 * 구체적인 사유를 그대로 보여줘야 신청자가 무엇을 다시 올려야 하는지 알 수 있으므로,
 * "오류가 발생했습니다" 같은 일반 문구로 덮지 않는다.
 */

/** 서류가 반려되어 다른 파일을 올려야 하는 사유 코드 (functions/utils/orgDocumentScreening.ts 와 동일) */
export const DOCUMENT_REJECT_CODES = [
    'UNREADABLE',
    'NOT_A_CERTIFICATE',
    'NOT_ACCEPTED_TYPE',
    'NO_IDENTIFIERS',
    'FOR_PROFIT',
] as const;

export type DocumentRejectCode = (typeof DOCUMENT_REJECT_CODES)[number];

export interface OrgApplicationErrorInfo {
    /** 오류 상자에 표시할 문구 */
    message: string;
    /** 증빙서류 문제라서 다른 파일을 다시 올려야 하는가 (파일 선택 영역 강조용) */
    needsNewDocument: boolean;
}

const GENERIC = '신청 중 오류가 발생했습니다. 다시 시도해주세요.';
const RATE_LIMITED = '요청 횟수를 초과했습니다. 잠시 후 다시 시도해주세요.';

/** 서버 문구를 그대로 보여줘도 되는 에러 코드 (사용자가 고칠 수 있는 입력·요건 문제) */
const PASSTHROUGH_CODES = new Set([
    'functions/failed-precondition',
    'functions/invalid-argument',
    'functions/out-of-range',
]);

/** Firebase Functions 에러에서 code·message·details 를 안전하게 꺼낸다 (any 캐스팅 금지) */
function readCallableError(err: unknown): { code: string; message: string; details: unknown } {
    if (typeof err !== 'object' || err === null) return { code: '', message: '', details: undefined };
    const record = err as Record<string, unknown>;
    return {
        code: typeof record.code === 'string' ? record.code : '',
        message: typeof record.message === 'string' ? record.message : '',
        details: record.details,
    };
}

function readRejectCode(details: unknown): DocumentRejectCode | null {
    if (typeof details !== 'object' || details === null) return null;
    const code = (details as Record<string, unknown>).code;
    return typeof code === 'string' && (DOCUMENT_REJECT_CODES as readonly string[]).includes(code)
        ? (code as DocumentRejectCode)
        : null;
}

/**
 * 신청 실패 원인을 사용자 안내로 변환한다.
 * 알 수 없는 오류는 원문을 노출하지 않고 일반 문구로 덮는다(내부 정보 노출 방지).
 */
export function describeOrgApplicationError(err: unknown): OrgApplicationErrorInfo {
    const { code, message, details } = readCallableError(err);

    if (code === 'functions/resource-exhausted' || message.includes('resource-exhausted') || message.includes('요청이 너무 많습니다')) {
        return { message: RATE_LIMITED, needsNewDocument: false };
    }

    if (PASSTHROUGH_CODES.has(code) && message) {
        return { message, needsNewDocument: readRejectCode(details) !== null };
    }

    return { message: GENERIC, needsNewDocument: false };
}
