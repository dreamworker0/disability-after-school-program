/**
 * MyStatsSummary — 월간 활동지원 통계 요약 컴포넌트 테스트
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import MyStatsSummary from '../../components/employee/MyStatsSummary';
import type { ActivityRecord } from '../../types/activityRecord';

describe('MyStatsSummary', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('로그가 없으면 렌더링하지 않음', () => {
        const { container } = render(<MyStatsSummary thisMonthRecords={[]} lastMonthRecords={[]} />);
        expect(container.innerHTML).toBe('');
    });

    it('이번 달 로그가 있으면 통계를 표시', () => {
        const thisMonthRecords = [
            { startTime: '10:00', endTime: '12:00' }, // 2 hours
            { startTime: '14:00', endTime: '15:30' }, // 1.5 hours
        ] as ActivityRecord[];

        render(<MyStatsSummary thisMonthRecords={thisMonthRecords} lastMonthRecords={[]} />);

        // 서비스 횟수 2
        expect(screen.getByText('2')).toBeDefined();
        // 총 제공시간 3.5
        expect(screen.getByText('3.5')).toBeDefined();
        // 라벨 확인
        expect(screen.getByText('서비스 횟수')).toBeDefined();
        expect(screen.getByText('총 제공시간')).toBeDefined();
    });

    it('지난 달 로그만 있어도 렌더링됨 (이번 달 0건 표시)', () => {
        const lastMonthRecords = [
            { startTime: '10:00', endTime: '12:00' },
        ] as ActivityRecord[];

        render(<MyStatsSummary thisMonthRecords={[]} lastMonthRecords={lastMonthRecords} />);

        // 이번 달 0건 → 서비스 횟수/제공시간/급여 모두 "0" 표시
        const zeros = screen.getAllByText('0');
        expect(zeros.length).toBeGreaterThanOrEqual(1);
    });
});
