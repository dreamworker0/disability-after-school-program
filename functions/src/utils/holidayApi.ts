/**
 * holidayApi — 공공데이터포털(한국천문연구원 특일 정보) API 클라이언트
 *
 * 왜 별도 모듈인가:
 * 공공데이터포털은 인증키 오류·트래픽 초과·서비스 점검 상황에서 `_type=json` 을
 * 붙여도 **XML 에러 문서**를 200/HTML 로 돌려준다. 그래서 응답을 곧바로
 * `response.json()` 으로 파싱하면 실제 원인이
 * `Unexpected token '<', "<OpenAPI_S"... is not valid JSON` 같은 SyntaxError 로
 * 덮여버려, Sentry 에 "N년 공휴일 API 호출 실패" 만 남고 무엇을 고쳐야 하는지
 * 알 수 없다. 이 모듈은 본문을 텍스트로 먼저 읽어 포털이 준 에러 코드/메시지를
 * 그대로 꺼내 올린다.
 *
 * 응답 규격: response.header.resultCode("00" 정상 / "03" 데이터없음),
 *           response.body.items.item[] (isHoliday, locdate, dateName)
 */
import { fetchWithRetry, type FetchWithRetryOptions } from "./fetchWithRetry";

const API_URL =
    "https://apis.data.go.kr/B090041/openapi/service/SpcdeInfoService/getRestDeInfo";

/** 공공데이터포털이 "데이터 없음"으로 응답하는 resultCode (에러가 아니다) */
const NODATA_RESULT_CODE = "03";

/** 한 해의 공휴일은 20건 내외 — 100건이면 페이지네이션 없이 충분하다 */
const NUM_OF_ROWS = 100;

/** 공휴일 API 호출/응답 실패. code 는 포털이 준 에러 코드(있는 경우). */
export class HolidayApiError extends Error {
    readonly code?: string;

    constructor(message: string, code?: string) {
        super(message);
        this.name = "HolidayApiError";
        this.code = code;
    }
}

export interface HolidayFetchResult {
    /** { 'YYYY-MM-DD': '공휴일명' } */
    holidays: Record<string, string>;
    /** 포털에 아직 해당 연도 데이터가 없음 (다음 연도 조회 시 정상 상황) */
    noData: boolean;
}

/**
 * 공공데이터포털 인증키를 쿼리스트링에 안전하게 붙일 수 있는 형태로 정규화한다.
 *
 * 포털은 인증키를 Encoding(퍼센트 인코딩됨) / Decoding(`+` `/` `=` 포함) 두 벌로
 * 발급한다. Decoding 키를 그대로 붙이면 `+` 가 공백으로 해석되어
 * SERVICE_KEY_IS_NOT_REGISTERED_ERROR 가 난다. 반대로 이미 인코딩된 키를
 * 다시 인코딩하면 `%` → `%25` 로 망가지므로, 퍼센트 인코딩 흔적이 있으면 그대로 둔다.
 */
export function normalizeServiceKey(rawKey: string): string {
    const key = rawKey.trim();
    return /%[0-9A-Fa-f]{2}/.test(key) ? key : encodeURIComponent(key);
}

/** XML 에러 응답에서 포털이 준 코드/메시지를 뽑아낸다. */
function extractPortalError(body: string): { code?: string; message?: string } {
    const pick = (tag: string): string | undefined => {
        const matched = new RegExp(`<${tag}>\\s*([^<]*)<\\/${tag}>`).exec(body);
        const value = matched?.[1]?.trim();
        return value ? value : undefined;
    };
    return {
        code: pick("returnReasonCode") ?? pick("resultCode"),
        message: pick("returnAuthMsg") ?? pick("resultMsg") ?? pick("errMsg"),
    };
}

/** 로그/에러 메시지에 넣을 수 있도록 응답 본문을 잘라낸다. */
function summarizeBody(body: string): string {
    return body.replace(/\s+/g, " ").trim().slice(0, 200);
}

interface RawItem {
    isHoliday?: unknown;
    locdate?: unknown;
    dateName?: unknown;
}

/** locdate(20260101) → '2026-01-01'. 형식이 어긋나면 null. */
function toDateString(locdate: unknown): string | null {
    const raw = String(locdate ?? "").trim();
    if (!/^\d{8}$/.test(raw)) return null;
    return `${raw.slice(0, 4)}-${raw.slice(4, 6)}-${raw.slice(6, 8)}`;
}

/**
 * 지정 연도의 공휴일 맵을 공공데이터포털에서 조회한다.
 *
 * 여러 연도를 연달아 조회하는 호출부는 기본값에 의존하지 말고 남은 시간 예산에 맞춰
 * timeoutMs·retries 를 계산해 넘긴다 (syncHolidays 의 planFetchBudget 참고) —
 * 기본값은 최악의 경우 연도당 30초 이상 걸려 함수 타임아웃을 유발할 수 있다.
 *
 * @throws {HolidayApiError} 네트워크 실패, HTTP 오류, 비정상(비 JSON) 응답, 포털 에러코드
 */
export async function fetchHolidaysForYear(
    serviceKey: string,
    year: number,
    options: FetchWithRetryOptions = { timeoutMs: 10000, retries: 2 },
): Promise<HolidayFetchResult> {
    if (!serviceKey.trim()) {
        throw new HolidayApiError("HOLIDAY_API_KEY 가 비어 있음 (functions/.env 확인)");
    }

    const url =
        `${API_URL}?serviceKey=${normalizeServiceKey(serviceKey)}` +
        `&solYear=${year}&pageNo=1&numOfRows=${NUM_OF_ROWS}&_type=json`;

    let response: Response;
    try {
        response = await fetchWithRetry(url, options);
    } catch (err: unknown) {
        // URL 에는 인증키가 들어 있으므로 메시지에 그대로 싣지 않는다.
        throw new HolidayApiError(`네트워크 실패: ${(err as Error).message}`);
    }

    const rawBody = await response.text();

    if (!response.ok) {
        const portal = extractPortalError(rawBody);
        throw new HolidayApiError(
            `HTTP ${response.status} ${response.statusText}` +
            (portal.message ? ` — ${portal.message}` : ` — ${summarizeBody(rawBody)}`),
            portal.code,
        );
    }

    let parsed: unknown;
    try {
        parsed = JSON.parse(rawBody);
    } catch {
        // 인증키 오류·트래픽 초과·점검 중이면 JSON 을 요청해도 XML 이 온다.
        const portal = extractPortalError(rawBody);
        if (portal.code || portal.message) {
            throw new HolidayApiError(
                `포털 오류 응답 (${portal.code ?? "코드없음"}): ${portal.message ?? "메시지없음"}`,
                portal.code,
            );
        }
        throw new HolidayApiError(`JSON 이 아닌 응답: ${summarizeBody(rawBody)}`);
    }

    const root = (parsed ?? {}) as {
        response?: {
            header?: { resultCode?: unknown; resultMsg?: unknown };
            // 결과가 없을 때 items 가 빈 문자열("")로 오는 케이스가 있다.
            body?: { totalCount?: unknown; items?: { item?: RawItem[] | RawItem } | "" };
        };
    };
    const header = root.response?.header;
    const resultCode = header?.resultCode === undefined ? undefined : String(header.resultCode);

    if (resultCode && resultCode !== "00") {
        const resultMsg = header?.resultMsg === undefined ? "메시지없음" : String(header.resultMsg);
        if (resultCode === NODATA_RESULT_CODE) {
            return { holidays: {}, noData: true };
        }
        throw new HolidayApiError(`포털 오류 응답 (${resultCode}): ${resultMsg}`, resultCode);
    }
    if (!header) {
        throw new HolidayApiError(`예상과 다른 응답 구조: ${summarizeBody(rawBody)}`);
    }

    const items = root.response?.body?.items;
    const rawItems = items ? items.item : undefined;
    const list: RawItem[] = Array.isArray(rawItems) ? rawItems : rawItems ? [rawItems] : [];

    const holidays: Record<string, string> = {};
    for (const item of list) {
        if (String(item.isHoliday ?? "").trim() !== "Y") continue;
        const dateStr = toDateString(item.locdate);
        if (!dateStr) continue;
        const name = String(item.dateName ?? "").trim();
        holidays[dateStr] = name || "공휴일";
    }

    return { holidays, noData: Object.keys(holidays).length === 0 };
}
