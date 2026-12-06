/**
 * holidayApi — 공공데이터포털 특일정보 API 클라이언트 단위 테스트.
 *
 * 실제 장애(Sentry: "2026년 공휴일 API 호출 실패")의 원인이 감춰지지 않도록,
 * XML 에러 응답·인증키 인코딩·비정상 응답 구조를 모두 커버한다.
 */
import { fetchHolidaysForYear, normalizeServiceKey, HolidayApiError } from '../utils/holidayApi';

const JSON_OK = {
    response: {
        header: { resultCode: '00', resultMsg: 'NORMAL SERVICE.' },
        body: {
            items: {
                item: [
                    { dateKind: '01', dateName: '1월1일', isHoliday: 'Y', locdate: 20260101, seq: 1 },
                    { dateKind: '01', dateName: '설날', isHoliday: 'Y', locdate: 20260217, seq: 1 },
                    { dateKind: '01', dateName: '어떤기념일', isHoliday: 'N', locdate: 20260301, seq: 1 },
                ],
            },
            numOfRows: 100,
            pageNo: 1,
            totalCount: 3,
        },
    },
};

/** 인증키 오류·트래픽 초과 시 포털이 _type=json 요청에도 돌려주는 XML */
const XML_AUTH_ERROR = `<?xml version="1.0" encoding="UTF-8"?>
<OpenAPI_ServiceResponse>
    <cmmMsgHeader>
        <errMsg>SERVICE ERROR</errMsg>
        <returnAuthMsg>SERVICE_KEY_IS_NOT_REGISTERED_ERROR</returnAuthMsg>
        <returnReasonCode>30</returnReasonCode>
    </cmmMsgHeader>
</OpenAPI_ServiceResponse>`;

describe('normalizeServiceKey', () => {
    it('Decoding 키(+ / = 포함)는 퍼센트 인코딩한다', () => {
        expect(normalizeServiceKey('ab+cd/ef==')).toBe('ab%2Bcd%2Fef%3D%3D');
    });

    it('이미 인코딩된 Encoding 키는 이중 인코딩하지 않는다', () => {
        const encoded = 'ab%2Bcd%2Fef%3D%3D';
        expect(normalizeServiceKey(encoded)).toBe(encoded);
    });

    it('앞뒤 공백/개행을 제거한다', () => {
        expect(normalizeServiceKey('  plainkey123\n')).toBe('plainkey123');
    });
});

describe('fetchHolidaysForYear', () => {
    const originalFetch = global.fetch;

    afterEach(() => {
        global.fetch = originalFetch;
        jest.restoreAllMocks();
    });

    // Response 본문은 한 번만 읽을 수 있으므로 호출마다 새 인스턴스를 만든다.
    const mockFetch = (body: string, init: ResponseInit = { status: 200 }) => {
        const spy = jest.fn().mockImplementation(() => Promise.resolve(new Response(body, init)));
        global.fetch = spy;
        return spy;
    };

    it('정상 응답에서 isHoliday=Y 만 날짜 맵으로 변환한다', async () => {
        mockFetch(JSON.stringify(JSON_OK));

        const result = await fetchHolidaysForYear('key', 2026, { retries: 0, baseDelayMs: 1 });

        expect(result.noData).toBe(false);
        expect(result.holidays).toEqual({
            '2026-01-01': '1월1일',
            '2026-02-17': '설날',
        });
    });

    it('요청 URL 에 인코딩된 인증키와 연도가 담긴다', async () => {
        const spy = mockFetch(JSON.stringify(JSON_OK));

        await fetchHolidaysForYear('ab+cd', 2027, { retries: 0, baseDelayMs: 1 });

        const url = spy.mock.calls[0][0] as string;
        expect(url).toContain('serviceKey=ab%2Bcd');
        expect(url).toContain('solYear=2027');
        expect(url).toContain('_type=json');
    });

    it('XML 에러 응답이면 포털 에러 메시지를 그대로 올린다 (SyntaxError 로 덮이지 않는다)', async () => {
        mockFetch(XML_AUTH_ERROR);

        const error = await fetchHolidaysForYear('key', 2026, { retries: 0, baseDelayMs: 1 })
            .catch((e: unknown) => e as HolidayApiError);

        expect(error).toBeInstanceOf(HolidayApiError);
        expect((error as HolidayApiError).message).toContain('SERVICE_KEY_IS_NOT_REGISTERED_ERROR');
        expect((error as HolidayApiError).code).toBe('30');
    });

    it('JSON 도 XML 도 아닌 응답이면 본문 앞부분을 담아 실패한다', async () => {
        mockFetch('<html><body>502 Bad Gateway</body></html>');

        await expect(
            fetchHolidaysForYear('key', 2026, { retries: 0, baseDelayMs: 1 }),
        ).rejects.toThrow(/JSON 이 아닌 응답/);
    });

    it('resultCode 03(NODATA) 은 에러가 아니라 noData 로 돌려준다', async () => {
        mockFetch(JSON.stringify({
            response: { header: { resultCode: '03', resultMsg: 'NODATA_ERROR' }, body: {} },
        }));

        const result = await fetchHolidaysForYear('key', 2027, { retries: 0, baseDelayMs: 1 });
        expect(result).toEqual({ holidays: {}, noData: true });
    });

    it('resultCode 가 00/03 이 아니면 코드와 메시지를 담아 실패한다', async () => {
        mockFetch(JSON.stringify({
            response: {
                header: { resultCode: '22', resultMsg: 'LIMITED_NUMBER_OF_SERVICE_REQUESTS_EXCEEDS_ERROR' },
                body: {},
            },
        }));

        await expect(
            fetchHolidaysForYear('key', 2026, { retries: 0, baseDelayMs: 1 }),
        ).rejects.toThrow(/22.*LIMITED_NUMBER_OF_SERVICE_REQUESTS_EXCEEDS_ERROR/);
    });

    it('items 가 단일 객체로 와도 배열처럼 처리한다', async () => {
        mockFetch(JSON.stringify({
            response: {
                header: { resultCode: '00', resultMsg: 'NORMAL SERVICE.' },
                body: { items: { item: { dateName: '임시공휴일', isHoliday: 'Y', locdate: 20260601 } } },
            },
        }));

        const result = await fetchHolidaysForYear('key', 2026, { retries: 0, baseDelayMs: 1 });
        expect(result.holidays).toEqual({ '2026-06-01': '임시공휴일' });
    });

    it('items 가 빈 문자열이면 noData 로 처리한다', async () => {
        mockFetch(JSON.stringify({
            response: {
                header: { resultCode: '00', resultMsg: 'NORMAL SERVICE.' },
                body: { items: '', totalCount: 0 },
            },
        }));

        const result = await fetchHolidaysForYear('key', 2027, { retries: 0, baseDelayMs: 1 });
        expect(result.noData).toBe(true);
    });

    it('locdate 형식이 깨진 항목은 건너뛰고 나머지는 살린다', async () => {
        mockFetch(JSON.stringify({
            response: {
                header: { resultCode: '00', resultMsg: 'NORMAL SERVICE.' },
                body: {
                    items: {
                        item: [
                            { dateName: '깨진날짜', isHoliday: 'Y', locdate: 'X' },
                            { dateName: '', isHoliday: 'Y', locdate: 20261225 },
                        ],
                    },
                },
            },
        }));

        const result = await fetchHolidaysForYear('key', 2026, { retries: 0, baseDelayMs: 1 });
        expect(result.holidays).toEqual({ '2026-12-25': '공휴일' });
    });

    it('네트워크 실패 메시지에 인증키가 노출되지 않는다', async () => {
        global.fetch = jest.fn().mockRejectedValue(new Error('getaddrinfo ENOTFOUND apis.data.go.kr'));

        const error = await fetchHolidaysForYear('super-secret-key', 2026, { retries: 0, baseDelayMs: 1 })
            .catch((e: unknown) => e as HolidayApiError);

        expect(error).toBeInstanceOf(HolidayApiError);
        expect((error as HolidayApiError).message).toContain('ENOTFOUND');
        expect((error as HolidayApiError).message).not.toContain('super-secret-key');
    });

    it('인증키가 비어 있으면 호출하지 않고 즉시 실패한다', async () => {
        const spy = mockFetch(JSON.stringify(JSON_OK));

        await expect(fetchHolidaysForYear('   ', 2026)).rejects.toThrow(/HOLIDAY_API_KEY/);
        expect(spy).not.toHaveBeenCalled();
    });

    it('HTTP 4xx 는 상태코드와 함께 실패한다', async () => {
        mockFetch('Forbidden', { status: 403, statusText: 'Forbidden' });

        await expect(
            fetchHolidaysForYear('key', 2026, { retries: 0, baseDelayMs: 1 }),
        ).rejects.toThrow(/HTTP 403/);
    });
});
