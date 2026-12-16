import { describe, it, expect } from 'vitest';
import { isMobilePhoneNumber } from '../../hooks/useOrgApplication';

// 기관 신청 승인 시 초대 코드가 신청자 번호로 카카오 알림톡으로 간다 → 휴대폰 번호만 받는다.
// 서버(functions/src/api/submitOrgApplication.ts)도 같은 규칙으로 검사한다.
describe('isMobilePhoneNumber', () => {
    it.each(['010-1234-5678', '01012345678', '011-123-4567', '016-1234-5678', '019 123 4567'])(
        '휴대폰 번호 %s 는 통과한다',
        (value) => {
            expect(isMobilePhoneNumber(value)).toBe(true);
        },
    );

    it.each(['', '02-123-4567', '031-1234-5678', '070-1234-5678', '1588-1234', '010-123-456', '012-1234-5678', '010-1234-56789'])(
        '휴대폰 번호가 아닌 %s 는 거부한다',
        (value) => {
            expect(isMobilePhoneNumber(value)).toBe(false);
        },
    );
});
