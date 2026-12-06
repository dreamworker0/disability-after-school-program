import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';

/**
 * 관리자 대시보드의 승인 모달에 넘기는 userId 는 users 문서 id(= Auth uid).
 *
 * users 문서에는 uid 필드가 없어 userData.uid 는 늘 비어 있다. 예전엔 userId='' 가 넘어가
 * 모달의 새 시간대 추가·빈 슬롯 저장·일괄 확인이 "권한 정보가 없어…" 토스트나 무반응으로
 * 끝났다(activityRecords create 규칙도 createdBy == request.auth.uid 를 요구한다).
 */

vi.mock('../../hooks/useAuth', () => ({
  useAuth: () => ({
    user: { uid: 'admin-1' },
    userData: { id: 'admin-1', organizationId: 'org-a', role: 'admin' },
  }),
}));

vi.mock('../../hooks/useAdminDashboardData', () => ({
  useAdminDashboardData: () => ({
    stats: { todayPresent: 0, todayAbsent: 0, pendingCount: 1 },
    loading: false,
    pendingRecords: [{ id: 'rec-1', date: '2026-10-18', beneficiaryId: 'ben-1' }],
    todayRecords: [],
    beneficiaries: [],
    showOnboarding: false,
    inviteCode: '',
    selectedRecordId: 'rec-1',
    specialRecords: [],
    confirmedAbsentRecords: [],
    absentBeneficiaries: [],
    isPast10AM: false,
    statCards: [],
    setSelectedRecordId: vi.fn(),
    setShowOnboarding: vi.fn(),
    handleCloseModal: vi.fn(),
    setTodayRecords: vi.fn(),
  }),
}));

vi.mock('../../components/admin/AdminWorkflowGuide', () => ({ default: () => null }));
vi.mock('../../components/admin/AdminOnboardingWizard', () => ({ default: () => null }));
vi.mock('../../components/admin/Dashboard/PendingRecordsList', () => ({ default: () => null }));
vi.mock('../../components/admin/Dashboard/AttendanceMonitor', () => ({ default: () => null }));
vi.mock('../../components/admin/ActivityRecordModal', () => ({
  default: (props: { userId: string; organizationId: string }) => (
    <div data-testid="record-modal" data-user-id={props.userId} data-org-id={props.organizationId} />
  ),
}));

import AdminDashboard from '../../components/admin/AdminDashboard';

describe('AdminDashboard — 승인 모달 userId', () => {
  it('users 문서 id 를 넘긴다', () => {
    render(<AdminDashboard />);
    const modal = screen.getByTestId('record-modal');
    expect(modal).toHaveAttribute('data-user-id', 'admin-1');
    expect(modal).toHaveAttribute('data-org-id', 'org-a');
  });
});
