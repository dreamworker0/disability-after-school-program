/**
 * sendAlimtalk — 발송 재시도 금지 회귀 가드
 *
 * 알림톡 발송 POST는 비멱등이라 재시도하면 사용자에게 중복 발송된다.
 * 2026-05 리팩터 커밋(ef4ea5f)이 retries: 3 을 유입시킨 전례가 있어,
 * 발송 함수가 fetchWithRetry 를 반드시 retries: 0 으로 부르는지 고정한다.
 * (.agent/rules/cloud-functions.md §7 주의사항 5)
 */
const mockFetchWithRetry = jest.fn();

jest.mock('../utils/fetchWithRetry', () => ({
    fetchWithRetry: (...args: unknown[]) => mockFetchWithRetry(...args),
}));

import { sendApprovalAlimtalk, sendRejectionAlimtalk } from '../utils/sendAlimtalk';

/** 원래 값이 없던 env 는 delete 로 복원 — `env.X = undefined` 는 문자열 "undefined"가 된다 */
function restoreEnv(key: string, original: string | undefined): void {
    if (original === undefined) delete process.env[key];
    else process.env[key] = original;
}

describe('sendAlimtalk 재시도 금지 (중복 발송 방지)', () => {
    let originalProxyUrl: string | undefined;
    let originalProxyToken: string | undefined;

    beforeEach(() => {
        jest.clearAllMocks();
        jest.spyOn(console, 'log').mockImplementation();
        jest.spyOn(console, 'error').mockImplementation();
        mockFetchWithRetry.mockResolvedValue({
            json: async () => ({ success: true }),
        });
        // 같은 jest 워커에서 다른 테스트 파일이 이어 돌므로, 기존 env 를 백업 후 복원한다
        originalProxyUrl = process.env.ALIMTALK_PROXY_URL;
        originalProxyToken = process.env.ALIMTALK_PROXY_TOKEN;
        process.env.ALIMTALK_PROXY_URL = 'https://proxy.test/send.php';
        process.env.ALIMTALK_PROXY_TOKEN = 'test-token';
    });

    afterEach(() => {
        jest.restoreAllMocks();
        restoreEnv('ALIMTALK_PROXY_URL', originalProxyUrl);
        restoreEnv('ALIMTALK_PROXY_TOKEN', originalProxyToken);
    });

    it('sendApprovalAlimtalk 은 retries: 0 으로 정확히 1회만 발송한다', async () => {
        const result = await sendApprovalAlimtalk('010-1234-5678', '홍길동', '테스트기관', 'INV123');

        expect(result.success).toBe(true);
        expect(mockFetchWithRetry).toHaveBeenCalledTimes(1);
        const opts = mockFetchWithRetry.mock.calls[0][1] as { retries?: number; method?: string };
        expect(opts.method).toBe('POST');
        expect(opts.retries).toBe(0);
    });

    it('프록시 예외 시 재던지지 않고 { success: false } 로 수렴한다 (호출측 폴백 유지)', async () => {
        mockFetchWithRetry.mockRejectedValue(new Error('timeout'));

        const result = await sendApprovalAlimtalk('01012345678', '홍길동', '테스트기관', 'INV123');

        expect(result.success).toBe(false);
        expect(mockFetchWithRetry).toHaveBeenCalledTimes(1);
    });

    it('sendRejectionAlimtalk 도 retries: 0 으로 정확히 1회만 발송한다', async () => {
        const result = await sendRejectionAlimtalk('010-1234-5678', '홍길동', '테스트기관', '2026. 8. 2.', '서류 확인 필요');

        expect(result.success).toBe(true);
        expect(mockFetchWithRetry).toHaveBeenCalledTimes(1);
        const opts = mockFetchWithRetry.mock.calls[0][1] as { retries?: number; method?: string };
        expect(opts.method).toBe('POST');
        expect(opts.retries).toBe(0);
    });
});

/**
 * 반려 알림톡 본문 고정 — 알리고에 등록된 UJ_8986 템플릿과 글자 단위로 일치해야 발송된다.
 * 고정 문구를 리팩터로 건드리면(띄어쓰기/줄바꿈 포함) 런타임에야 발송 거부로 드러나므로 여기서 고정한다.
 */
describe('sendRejectionAlimtalk 템플릿 일치 (UJ_8986)', () => {
    let originalProxyUrl: string | undefined;
    let originalProxyToken: string | undefined;

    beforeEach(() => {
        jest.clearAllMocks();
        jest.spyOn(console, 'log').mockImplementation();
        jest.spyOn(console, 'warn').mockImplementation();
        jest.spyOn(console, 'error').mockImplementation();
        mockFetchWithRetry.mockResolvedValue({ json: async () => ({ success: true }) });
        originalProxyUrl = process.env.ALIMTALK_PROXY_URL;
        originalProxyToken = process.env.ALIMTALK_PROXY_TOKEN;
        process.env.ALIMTALK_PROXY_URL = 'https://proxy.test/send.php';
        process.env.ALIMTALK_PROXY_TOKEN = 'test-token';
    });

    afterEach(() => {
        jest.restoreAllMocks();
        restoreEnv('ALIMTALK_PROXY_URL', originalProxyUrl);
        restoreEnv('ALIMTALK_PROXY_TOKEN', originalProxyToken);
    });

    function sentParams(): Record<string, string> {
        const body = JSON.parse((mockFetchWithRetry.mock.calls[0][1] as { body: string }).body);
        return body.aligo_params as Record<string, string>;
    }

    it('등록 템플릿과 동일한 본문·tpl_code 로 발송한다', async () => {
        await sendRejectionAlimtalk('010-1234-5678', '홍길동', '햇살복지관', '2026. 8. 2.', '고유번호증의 기관명이 다릅니다.');

        const params = sentParams();
        expect(params.tpl_code).toBe('UJ_8986');
        expect(params.receiver_1).toBe('01012345678'); // 하이픈 제거
        expect(params.subject_1).toBe('장애청소년방과후교실관리 프로그램');
        expect(params.emtitle_1).toBe('기관 신청 결과 안내');
        // "■ 반려 사유: " 의 콜론 뒤 공백까지 등록 템플릿과 동일해야 한다.
        expect(params.message_1).toBe(
            '안녕하세요, 홍길동님.\n' +
            '장애청소년 방과후교실관리 프로그램에 신청하신 기관 등록이 아래와 같은 사유로 반려되었습니다.\n' +
            '내용을 확인하신 후 정보를 수정하여 다시 신청해 주시기 바랍니다.\n' +
            '■ 신청 기관: 햇살복지관\n' +
            '■ 신청 일자: 2026. 8. 2.\n' +
            '■ 반려 사유: \n' +
            '고유번호증의 기관명이 다릅니다.'
        );
        // 버튼 없는 템플릿 — button_1 을 넣으면 알리고가 거부한다.
        expect(params.button_1).toBeUndefined();
    });

    it('사유가 비면 발송하지 않는다 (신청자가 고칠 것을 알 수 없는 안내 차단)', async () => {
        const result = await sendRejectionAlimtalk('01012345678', '홍길동', '햇살복지관', '2026. 8. 2.', '   ');

        expect(result.success).toBe(false);
        expect(mockFetchWithRetry).not.toHaveBeenCalled();
    });
});
