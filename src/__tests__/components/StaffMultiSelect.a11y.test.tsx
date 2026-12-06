import { render } from '@testing-library/react';
import { axe } from 'jest-axe';
import { describe, it, expect } from 'vitest';
import StaffMultiSelect from '../../components/admin/ClassMatching/StaffMultiSelect';
import type { User } from '../../types/user';

// 접근성은 이 앱에서 "타협 불가" 원칙이다(.agent/rules/accessibility.md).
// jest-axe 매처는 src/__tests__/setup.ts 에서 전역 등록돼 있다(toHaveNoViolations).
// 이 스모크는 반편성 담당인력 선택 UI(퇴사자 재배정 동선의 핵심)에 접근성 위반이
// 들어오면 CI 에서 실패시킨다.

const staff = (id: string, name: string, status: User['status'] = 'active'): User =>
    ({ id, name, status, email: `${id}@e2e.test`, role: 'employee', organizationId: 'org' } as unknown as User);

describe('StaffMultiSelect 접근성', () => {
    it('기본 렌더(담당자 지정 상태)에 접근성 위반이 없다', async () => {
        const staffs = [staff('s1', '김관리'), staff('s2', '이활동')];
        const { container } = render(
            <StaffMultiSelect value={['s1']} staffs={staffs} assignableStaffs={staffs} onChange={() => {}} />
        );
        expect(await axe(container)).toHaveNoViolations();
    });

    it('퇴사자 칩(경고 배지)이 포함돼도 접근성 위반이 없다', async () => {
        const resigned = staff('s1', '박지원', 'resigned');
        const active = staff('s2', '김관리');
        const { container } = render(
            <StaffMultiSelect value={['s1']} staffs={[resigned, active]} assignableStaffs={[active]} onChange={() => {}} />
        );
        expect(await axe(container)).toHaveNoViolations();
    });
});
