import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import TodayDashboard from '../../components/employee/TodayDashboard';

// 1. Navigation 모킹
vi.mock('react-router-dom', async () => {
    const actual = await vi.importActual<Record<string, unknown>>('react-router-dom');
    return {
        ...actual,
        useNavigate: () => vi.fn(),
    };
});

// 2. Auth 모킹
vi.mock('../../hooks/useAuth', () => ({
    useAuth: () => ({
        user: { uid: 'test-user-123' },
        userData: { welcomeDismissed: true, organizationId: 'test-org', id: 'emp-1' },
    }),
}));

// 3. 비즈니스 훅 모킹
let mockUseTodayDashboardReturn: Record<string, unknown> = {};

vi.mock('../../hooks/useTodayDashboard', () => ({
    useTodayDashboard: () => mockUseTodayDashboardReturn
}));

describe('TodayDashboard', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mockUseTodayDashboardReturn = {
            isLoading: false,
            plans: [],
            beneficiaries: {},
            myMatchings: [],
            myGroups: [],
            todayRecords: [],
            holidays: [],
            refresh: vi.fn(),
            fetchedDateStr: '2026-05-07'
        };
        // 현재 시간을 2026-05-07로 고정 (옵셔널)
        vi.useFakeTimers();
        vi.setSystemTime(new Date(2026, 4, 7)); // 2026년 5월 7일 (달은 0-indexed)
    });

    it('로딩 중일 때 로딩 인디케이터가 표시된다', () => {
        mockUseTodayDashboardReturn.isLoading = true;
        render(
            <MemoryRouter>
                <TodayDashboard />
            </MemoryRouter>
        );
        expect(screen.getByText('⏳')).toBeInTheDocument();
    });

    it('로딩 완료 시 메인 타이틀이 정상적으로 렌더링된다', () => {
        render(
            <MemoryRouter>
                <TodayDashboard />
            </MemoryRouter>
        );
        expect(screen.getByText(/이용자 목록/i)).toBeInTheDocument();
    });

    it('데이터가 없을 때 기본 렌더링이 크래시 없이 동작한다', () => {
        const { container } = render(
            <MemoryRouter>
                <TodayDashboard />
            </MemoryRouter>
        );
        expect(container).toBeInTheDocument();
    });
});
