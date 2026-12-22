import { describe, expect, it } from 'vitest';
import { summarizeFunctionLogs } from '../lib/functionsHealth';

describe('summarizeFunctionLogs', () => {
    it('심각도 글자로 세고 함수별 에러를 많은 순으로 준다', () => {
        const output = [
            '2026-12-22T03:19:45.789365160Z I askAI: ok',
            '2026-12-22T03:19:46.000000000Z E askAI: boom',
            '2026-12-22T03:19:47.000000000Z E backupFirestore: failed',
            '2026-12-22T03:19:48.000000000Z C backupFirestore: failed again',
            '2026-12-22T03:19:49.000000000Z W holidayProxy: slow',
        ].join('\n');

        expect(summarizeFunctionLogs(output)).toEqual({
            entries: 5,
            errors: 3,
            warnings: 1,
            errorsByFunction: [['backupFirestore', 2], ['askAI', 1]],
        });
    });

    it("본문에 'error' 가 있어도 정상 기록이면 에러로 세지 않는다", () => {
        const output = '2026-12-22T03:19:45.789Z N restoreUser: {"status":{},"note":"error handler deployed"}';
        expect(summarizeFunctionLogs(output)).toMatchObject({ entries: 1, errors: 0, warnings: 0 });
    });

    it('스택 트레이스처럼 이어지는 줄은 따로 세지 않는다', () => {
        const output = '2026-12-22T03:19:45.789Z E askAI: Error: x\r\n    at foo (bar.ts:1:1)\r\n    Error: cause\r\n';
        expect(summarizeFunctionLogs(output)).toMatchObject({ entries: 1, errors: 1 });
    });

    it('읽을 수 있는 로그가 없으면 0건이다', () => {
        expect(summarizeFunctionLogs("error: unknown option '--limit'").entries).toBe(0);
    });
});
