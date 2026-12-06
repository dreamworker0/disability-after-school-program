import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import SuperAdminLayout from '../../components/superAdmin/SuperAdminLayout';

vi.mock('../../hooks/useAuth', () => ({
    useAuth: () => ({ user: { email: 'admin@example.com' } }),
}));

vi.mock('../../hooks/useTheme', () => ({
    useTheme: () => ({ isDark: false, toggleTheme: vi.fn() }),
}));

vi.mock('../../lib/auth', () => ({
    logout: vi.fn(),
}));

vi.mock('../../lib/firestore/organizations', () => ({
    getApprovedOrganizations: vi.fn(() => new Promise(() => {})),
    getPendingOrganizationsCount: vi.fn(() => new Promise(() => {})),
    getApprovedOrganizationsCount: vi.fn(() => new Promise(() => {})),
}));

vi.mock('../../lib/firestore/users', () => ({
    getOrgMemberCounts: vi.fn(() => new Promise(() => {})),
}));

vi.mock('../../lib/firestore/feedbacks', () => ({
    getUnreadFeedbacksCount: vi.fn(() => new Promise(() => {})),
}));

vi.mock('../../lib/firestore/superAdmin', () => ({
    getSuperAdminsCount: vi.fn(() => new Promise(() => {})),
}));

vi.mock('../../lib/lazyWithRetry', () => ({
    lazyWithRetry: () => () => null,
}));

describe('SuperAdminLayout brand heading', () => {
    it('방과후교실 서비스명과 이메일만 표시한다', () => {
        render(
            <MemoryRouter initialEntries={['/dashboard']}>
                <SuperAdminLayout />
            </MemoryRouter>,
        );

        expect(screen.getByText('방과후교실')).toBeInTheDocument();
        expect(screen.queryByText('시스템 관리자')).not.toBeInTheDocument();
        expect(screen.getByText('admin@example.com')).toBeInTheDocument();
    });
});
