/**
 * AdminOnboardingWizard — 시작 가이드
 *
 * "건너뛰기"는 기기가 아니라 **기관**에 기록해야 한다. 기기에 두면 같은 기관의
 * 다른 관리자에게 위자드가 처음부터 다시 뜨고, 브라우저를 지우면 부활한다.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { format } from 'date-fns';

const mockUpdateOrganization = vi.fn();
vi.mock('../../lib/firestore/organizations', () => ({
  updateOrganization: (...a: unknown[]) => mockUpdateOrganization(...a),
}));
vi.mock('react-router-dom', () => ({ useNavigate: () => vi.fn() }));
vi.mock('../../hooks/useToast', () => ({ useToast: () => ({ showToast: vi.fn() }) }));
vi.mock('../../lib/logger', () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
}));

import AdminOnboardingWizard from '../../components/admin/AdminOnboardingWizard';

const THIS_MONTH = format(new Date(), 'yyyy-MM');

describe('AdminOnboardingWizard', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockUpdateOrganization.mockResolvedValue(undefined);
    localStorage.clear();
  });
  afterEach(() => localStorage.clear());

  it('건너뛰기는 기관 문서에 이번 달로 기록한다 (기기에는 남기지 않는다)', () => {
    const onDismiss = vi.fn();
    render(<AdminOnboardingWizard inviteCode="CODE" organizationId="org1" onDismiss={onDismiss} />);

    fireEvent.click(screen.getByText('건너뛰기'));

    expect(mockUpdateOrganization).toHaveBeenCalledWith('org1', {
      onboardingDismissedYearMonth: THIS_MONTH,
    });
    expect(onDismiss).toHaveBeenCalled();
    expect(localStorage.getItem('admin-onboarding-dismissed')).toBeNull();
  });

  it('기관 정보가 없으면 기록 없이 이번 세션에서만 닫는다', () => {
    const onDismiss = vi.fn();
    render(<AdminOnboardingWizard inviteCode="CODE" organizationId={null} onDismiss={onDismiss} />);

    fireEvent.click(screen.getByText('건너뛰기'));

    expect(mockUpdateOrganization).not.toHaveBeenCalled();
    expect(onDismiss).toHaveBeenCalled();
  });

  it('기록 저장이 실패해도 화면은 닫힌다', () => {
    mockUpdateOrganization.mockRejectedValue(new Error('denied'));
    const onDismiss = vi.fn();
    render(<AdminOnboardingWizard inviteCode="CODE" organizationId="org1" onDismiss={onDismiss} />);

    fireEvent.click(screen.getByText('건너뛰기'));

    expect(onDismiss).toHaveBeenCalled();
  });

  describe('shouldShow — 순수 판정', () => {
    it('이용자 0명 + 직원 1명 이하이면 표시 대상이다', () => {
      expect(AdminOnboardingWizard.shouldShow(0, 1)).toBe(true);
      expect(AdminOnboardingWizard.shouldShow(0, 0)).toBe(true);
    });

    it('이미 시작한 기관은 표시 대상이 아니다', () => {
      expect(AdminOnboardingWizard.shouldShow(3, 1)).toBe(false);
      expect(AdminOnboardingWizard.shouldShow(0, 5)).toBe(false);
    });

    it('기기에 남은 예전 흔적(localStorage)에 영향받지 않는다', () => {
      localStorage.setItem('admin-onboarding-dismissed', 'true');
      expect(AdminOnboardingWizard.shouldShow(0, 1)).toBe(true);
    });
  });
});
