import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';

/**
 * 반별 매칭 화면의 '반 일정 짜기' 패널에 넘기는 uid 는 users 문서 id(= Auth uid).
 *
 * users 문서에는 uid 필드가 없어 userData.uid 는 늘 비어 있다. 예전엔 uid='' 가 넘어가
 * replaceGroupActivityPlansBatch 가 집단 계획을 createdBy: '' 로 저장했다(activityPlans 규칙은
 * createdBy 를 검사하지 않아 저장 자체는 됐다).
 */

vi.mock('../../hooks/useClassMatchingManager', () => ({
  useClassMatchingManager: () => ({
    userData: { id: 'admin-1', organizationId: 'org-a', role: 'admin' },
    loading: false,
    saving: false,
    beneficiaries: [],
    setBeneficiaries: vi.fn(),
    staffs: [],
    assignableStaffs: [],
    groups: [],
    matchings: [],
    yearMonth: '2026-10',
    isGroupManagerOpen: false,
    setIsGroupManagerOpen: vi.fn(),
    localGroups: [],
    setLocalGroups: vi.fn(),
    unassignedSearch: '',
    setUnassignedSearch: vi.fn(),
    editingBeneficiary: null,
    setEditingBeneficiary: vi.fn(),
    templates: [],
    monthlyActivities: [],
    selectedGroupForPlan: 'A',
    setSelectedGroupForPlan: vi.fn(),
    planDate: '2026-10-19',
    changePlanDate: vi.fn(),
    planDateAutoMoved: false,
    isPlanDateNonOperating: false,
    goToPlanToday: vi.fn(),
    handleSaveGroups: vi.fn(),
    handleSaveAll: vi.fn(),
    refreshMonthlyActivities: vi.fn(),
    getGroupStaffIds: vi.fn(() => []),
    assignToGroup: vi.fn(),
    removeFromGroup: vi.fn(),
    setGroupStaffs: vi.fn(),
    getGroupStaffNameOverride: vi.fn(() => ''),
    setGroupStaffNameOverride: vi.fn(),
    getBeneficiaryName: vi.fn(() => ''),
    setYearMonth: vi.fn(),
    unassigned: [],
    filteredUnassigned: [],
    isDirty: false,
  }),
}));

vi.mock('../../components/admin/ClassMatching/GroupActivityPlanPanel', () => ({
  default: (props: { uid: string; orgId: string }) => (
    <div data-testid="plan-panel" data-uid={props.uid} data-org-id={props.orgId} />
  ),
}));

import ClassMatchingManager from '../../components/admin/ClassMatchingManager';

describe('ClassMatchingManager — 반 일정 패널 uid', () => {
  it('users 문서 id 를 넘긴다', () => {
    render(<ClassMatchingManager />);
    const panel = screen.getByTestId('plan-panel');
    expect(panel).toHaveAttribute('data-uid', 'admin-1');
    expect(panel).toHaveAttribute('data-org-id', 'org-a');
  });
});
