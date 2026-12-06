/**
 * orgApplicationError — 신청 실패 안내 회귀 가드
 *
 * 서류 반려(failed-precondition + details.code)는 서버 문구가 그대로 보여야 신청자가
 * 무엇을 다시 올려야 하는지 알 수 있다. 과거처럼 모든 실패를 "신청 중 오류가 발생했습니다"로
 * 덮으면 접수 게이트가 사용자에게는 원인 불명의 실패로만 보인다.
 */
import { describe, it, expect } from 'vitest';
import { describeOrgApplicationError } from '../../lib/orgApplicationError';

/** Firebase Functions 콜러블 에러 흉내 */
function callableError(code: string, message: string, details?: unknown) {
    return Object.assign(new Error(message), { code, details });
}

describe('describeOrgApplicationError', () => {
    it('서류 반려 사유는 서버 문구를 그대로 보여주고 재업로드를 유도한다', () => {
        const err = callableError(
            'functions/failed-precondition',
            '영리법인(주식회사 등) 서류로 확인되어 접수할 수 없습니다. 이 서비스는 비영리 기관 전용입니다.',
            { code: 'FOR_PROFIT' },
        );
        expect(describeOrgApplicationError(err)).toEqual({
            message: '영리법인(주식회사 등) 서류로 확인되어 접수할 수 없습니다. 이 서비스는 비영리 기관 전용입니다.',
            needsNewDocument: true,
        });
    });

    it('약관 개정 등 서류와 무관한 failed-precondition 은 재업로드를 요구하지 않는다', () => {
        const err = callableError('functions/failed-precondition', '약관 또는 개인정보 처리방침이 개정되었습니다.');
        expect(describeOrgApplicationError(err)).toEqual({
            message: '약관 또는 개인정보 처리방침이 개정되었습니다.',
            needsNewDocument: false,
        });
    });

    it('알 수 없는 reject 코드는 재업로드 강조 없이 문구만 보여준다', () => {
        const err = callableError('functions/failed-precondition', '서류를 확인할 수 없습니다.', { code: 'SOMETHING_NEW' });
        expect(describeOrgApplicationError(err).needsNewDocument).toBe(false);
    });

    it('Rate Limit 초과는 재시도 안내로 바꾼다', () => {
        const err = callableError('functions/resource-exhausted', '요청이 너무 많습니다. 1시간 후 다시 시도해주세요.');
        expect(describeOrgApplicationError(err).message).toContain('요청 횟수를 초과');
    });

    it('용량 초과·형식 오류도 서버 문구를 살린다', () => {
        expect(describeOrgApplicationError(callableError('functions/out-of-range', '파일 크기는 5MB를 초과할 수 없습니다.')).message)
            .toBe('파일 크기는 5MB를 초과할 수 없습니다.');
        expect(describeOrgApplicationError(callableError('functions/invalid-argument', '잘못된 이미지 형식입니다.')).message)
            .toBe('잘못된 이미지 형식입니다.');
    });

    it('알 수 없는 오류는 내부 메시지를 노출하지 않는다', () => {
        expect(describeOrgApplicationError(callableError('functions/internal', 'INTERNAL')).message)
            .toBe('신청 중 오류가 발생했습니다. 다시 시도해주세요.');
        expect(describeOrgApplicationError(new Error('boom')).message)
            .toBe('신청 중 오류가 발생했습니다. 다시 시도해주세요.');
        expect(describeOrgApplicationError(undefined).message)
            .toBe('신청 중 오류가 발생했습니다. 다시 시도해주세요.');
    });
});
