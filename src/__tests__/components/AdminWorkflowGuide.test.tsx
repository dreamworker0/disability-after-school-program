/**
 * AdminWorkflowGuide — 운영 순서 가이드
 *
 * 준비 완료 표시는 기기(localStorage)가 아니라 **기관 문서**에 있어야 한다.
 * 기기에 두면 담당자마다 다르게 보이고, 한 번 켜지면 새 달에 반편성이 비어 있어도
 * 영영 안내가 안 뜬다(영구 숨김). 여기서는 그 소유 주체와 기간 범위를 고정한다.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { format } from 'date-fns';

const mockGetOrganization = vi.fn();
const mockUpdateOrganization = vi.fn();
const mockGetClassMatchings = vi.fn();
const mockGetActivityPlansByMonth = vi.fn();
const mockGetActivityRecordsByMonth = vi.fn();

vi.mock('../../lib/firestore/organizations', () => ({
  getOrganization: (...a: unknown[]) => mockGetOrganization(...a),
  updateOrganization: (...a: unknown[]) => mockUpdateOrganization(...a),
}));
vi.mock('../../lib/firestore/classMatchings', () => ({
  getClassMatchings: (...a: unknown[]) => mockGetClassMatchings(...a),
}));
vi.mock('../../lib/firestore/activityPlans', () => ({
  getActivityPlansByMonth: (...a: unknown[]) => mockGetActivityPlansByMonth(...a),
}));
vi.mock('../../lib/firestore/activityRecords', () => ({
  getActivityRecordsByMonth: (...a: unknown[]) => mockGetActivityRecordsByMonth(...a),
}));
vi.mock('react-router-dom', () => ({ useNavigate: () => vi.fn() }));
vi.mock('../../lib/logger', () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
}));

import AdminWorkflowGuide from '../../components/admin/AdminWorkflowGuide';

const THIS_MONTH = format(new Date(), 'yyyy-MM');
const ORG = 'org1';

/** 준비가 덜 된 기관 (반편성·계획·기록 모두 없음) */
const seedIncomplete = () => {
  mockGetClassMatchings.mockResolvedValue([]);
  mockGetActivityPlansByMonth.mockResolvedValue([]);
  mockGetActivityRecordsByMonth.mockResolvedValue([]);
};

/** 1~4단계가 모두 끝난 기관 */
const seedComplete = () => {
  mockGetClassMatchings.mockResolvedValue([{ id: 'm1', group: 'A반' }]);
  mockGetActivityPlansByMonth.mockResolvedValue([{ id: 'p1' }]);
  mockGetActivityRecordsByMonth.mockResolvedValue([{ id: 'r1', status: 'completed' }]);
};

describe('AdminWorkflowGuide — 준비 완료 표시의 소유 주체', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockUpdateOrganization.mockResolvedValue(undefined);
    localStorage.clear();
  });
  afterEach(() => localStorage.clear());

  it('기관 문서에 이번 달 완료가 기록돼 있으면 신호 조회를 건너뛴다', async () => {
    mockGetOrganization.mockResolvedValue({ workflowGuideCompletedYearMonth: THIS_MONTH });
    seedIncomplete();

    render(<AdminWorkflowGuide organizationId={ORG} beneficiaryCount={0} />);

    await waitFor(() => expect(mockGetOrganization).toHaveBeenCalledWith(ORG));
    expect(mockGetClassMatchings).not.toHaveBeenCalled();
    expect(screen.queryByText('운영 순서 가이드')).toBeNull();
  });

  it('지난 달 완료 기록은 이번 달을 가리지 않는다 (영구 숨김 방지)', async () => {
    mockGetOrganization.mockResolvedValue({ workflowGuideCompletedYearMonth: '2000-01' });
    seedIncomplete();

    render(<AdminWorkflowGuide organizationId={ORG} beneficiaryCount={0} />);

    await waitFor(() => expect(screen.getByText('운영 순서 가이드')).toBeDefined());
    expect(mockGetClassMatchings).toHaveBeenCalledWith(ORG, THIS_MONTH);
  });

  it('다른 담당자가 기기에 남긴 흔적(localStorage)은 더 이상 가이드를 가리지 않는다', async () => {
    // 예전 구현이 쓰던 키. 남아 있어도 무시돼야 한다.
    localStorage.setItem('admin-workflow-complete', 'true');
    mockGetOrganization.mockResolvedValue({});
    seedIncomplete();

    render(<AdminWorkflowGuide organizationId={ORG} beneficiaryCount={0} />);

    await waitFor(() => expect(screen.getByText('운영 순서 가이드')).toBeDefined());
  });

  it('핵심 단계가 모두 끝나면 기관 문서에 이번 달로 기록하고 화면에서 감춘다', async () => {
    mockGetOrganization.mockResolvedValue({});
    seedComplete();

    render(<AdminWorkflowGuide organizationId={ORG} beneficiaryCount={3} />);

    await waitFor(() => expect(mockUpdateOrganization).toHaveBeenCalledWith(ORG, {
      workflowGuideCompletedYearMonth: THIS_MONTH,
    }));
    expect(screen.queryByText('운영 순서 가이드')).toBeNull();
    // 기기에는 아무것도 남기지 않는다
    expect(localStorage.getItem('admin-workflow-complete')).toBeNull();
  });

  it('완료 표시 저장에 실패해도(직원 권한 등) 화면은 정상 동작한다', async () => {
    mockGetOrganization.mockResolvedValue({});
    mockUpdateOrganization.mockRejectedValue(Object.assign(new Error('denied'), { code: 'permission-denied' }));
    seedComplete();

    render(<AdminWorkflowGuide organizationId={ORG} beneficiaryCount={3} />);

    await waitFor(() => expect(mockUpdateOrganization).toHaveBeenCalled());
    expect(screen.queryByText('운영 순서 가이드')).toBeNull();
  });

  it('status:hidden 툼스톤만 있는 기관은 활동기록 단계를 완료로 보지 않는다', async () => {
    mockGetOrganization.mockResolvedValue({});
    mockGetClassMatchings.mockResolvedValue([{ id: 'm1', group: 'A반' }]);
    mockGetActivityPlansByMonth.mockResolvedValue([{ id: 'p1' }]);
    mockGetActivityRecordsByMonth.mockResolvedValue([{ id: 'r1', status: 'hidden' }]);

    render(<AdminWorkflowGuide organizationId={ORG} beneficiaryCount={3} />);

    // 가이드가 계속 보이고(=미완료), 완료 기록도 남기지 않는다
    await waitFor(() => expect(screen.getByText('운영 순서 가이드')).toBeDefined());
    expect(mockUpdateOrganization).not.toHaveBeenCalled();
  });
});
