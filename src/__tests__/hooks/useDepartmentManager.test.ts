/**
 * useDepartmentManager — 기관 부서(organization.departments) 추가·삭제·이름 변경
 *
 * - 중복 부서명 거부, 소속 직원이 있는 부서 삭제 거부(퇴사·비활성 직원 포함)
 * - 이름 변경 시 소속 직원 문서도 함께 바꾸되, 소속 직원이 없으면 빈 배치를 커밋하지 않는다
 *   (빈 배치 commit 은 Firestore 가 invalid-argument 로 던진다)
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import type { User } from '../../types/user';
import type { Organization } from '../../types/organization';

const mockUpdateOrganization = vi.fn();
vi.mock('../../lib/firestore', () => ({ updateOrganization: (...a: unknown[]) => mockUpdateOrganization(...a) }));
vi.mock('../../lib/firebase', () => ({ db: { __db: true } }));
const batchUpdate = vi.fn();
const batchCommit = vi.fn();
const mockWriteBatch = vi.fn(() => ({ update: batchUpdate, commit: batchCommit }));
vi.mock('firebase/firestore', () => ({
  doc: (_db: unknown, col: string, id: string) => `${col}/${id}`,
  writeBatch: () => mockWriteBatch(),
}));

import { useDepartmentManager } from '../../hooks/employeeManager/useDepartmentManager';

const user = (id: string, department: string, status: User['status'] = 'active'): User => ({
  id, name: id, email: `${id}@x.kr`, role: 'employee', organizationId: 'org-A', status, department,
});
const ORG = { id: 'org-A', name: '기관A', departments: ['사회복지팀', '운영팀'] } as unknown as Organization;

function setup(opts: { organization?: Organization | null; employees?: User[]; disabled?: User[]; confirm?: boolean } = {}) {
  const deps = {
    orgId: 'org-A',
    organization: opts.organization === undefined ? ORG : opts.organization,
    setOrganization: vi.fn(),
    employees: opts.employees ?? [user('e1', '사회복지팀')],
    disabledEmployees: opts.disabled ?? [],
    // useRetry 는 실패 처리만 담당하므로, 여기선 그대로 실행하는 대역으로 충분하다
    runWithRetry: async <T,>(_key: string, fn: () => Promise<T>): Promise<T | undefined> => fn(),
    showToast: vi.fn(),
    confirm: vi.fn().mockResolvedValue(opts.confirm ?? true),
    fetchData: vi.fn().mockResolvedValue(undefined),
  };
  const { result } = renderHook(() => useDepartmentManager(deps));
  return { api: result.current, deps };
}

describe('useDepartmentManager', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockUpdateOrganization.mockResolvedValue(undefined);
    batchCommit.mockResolvedValue(undefined);
  });

  describe('추가', () => {
    it('앞뒤 공백을 지워 뒤에 붙이고 기관 상태도 갱신한다', async () => {
      const { api, deps } = setup();
      await act(async () => { await api.handleAddDepartment('  프로그램팀 '); });
      expect(mockUpdateOrganization).toHaveBeenCalledWith('org-A', { departments: ['사회복지팀', '운영팀', '프로그램팀'] });
      expect(deps.setOrganization).toHaveBeenCalledWith(expect.objectContaining({ departments: ['사회복지팀', '운영팀', '프로그램팀'] }));
      expect(deps.showToast).toHaveBeenCalledWith('부서가 추가되었습니다.', 'success');
    });

    it('이미 있는 부서명·빈 이름은 저장하지 않는다', async () => {
      const { api, deps } = setup();
      await act(async () => { await api.handleAddDepartment('운영팀'); });
      expect(deps.showToast).toHaveBeenCalledWith('이미 존재하는 부서입니다.', 'warning');
      await act(async () => { await api.handleAddDepartment('   '); });
      expect(mockUpdateOrganization).not.toHaveBeenCalled();
    });

    it('기관 정보가 아직 없으면 무시한다', async () => {
      const { api } = setup({ organization: null });
      await act(async () => { await api.handleAddDepartment('프로그램팀'); });
      expect(mockUpdateOrganization).not.toHaveBeenCalled();
    });
  });

  describe('삭제', () => {
    it('소속 직원이 있으면(퇴사·비활성 포함) 삭제를 거부한다', async () => {
      const { api, deps } = setup({ employees: [], disabled: [user('r1', '운영팀', 'resigned')] });
      await act(async () => { await api.handleDeleteDepartment('운영팀'); });
      expect(deps.showToast).toHaveBeenCalledWith("'운영팀' 부서에 소속된 직원이 있어 삭제할 수 없습니다.", 'error');
      expect(deps.confirm).not.toHaveBeenCalled();
      expect(mockUpdateOrganization).not.toHaveBeenCalled();
    });

    it('소속 직원이 없으면 확인 후 목록에서 뺀다', async () => {
      const { api, deps } = setup();
      await act(async () => { await api.handleDeleteDepartment('운영팀'); });
      expect(deps.confirm).toHaveBeenCalledWith(expect.objectContaining({ confirmColor: 'danger' }));
      expect(mockUpdateOrganization).toHaveBeenCalledWith('org-A', { departments: ['사회복지팀'] });
      expect(deps.showToast).toHaveBeenCalledWith('부서가 삭제되었습니다.', 'success');
    });

    it('확인을 취소하면 지우지 않는다', async () => {
      const { api } = setup({ confirm: false });
      await act(async () => { await api.handleDeleteDepartment('운영팀'); });
      expect(mockUpdateOrganization).not.toHaveBeenCalled();
    });
  });

  describe('이름 변경', () => {
    it('소속 직원(퇴사자 포함) 문서의 부서명도 한 배치로 바꾼 뒤 기관 목록을 바꾸고 다시 불러온다', async () => {
      const { api, deps } = setup({
        employees: [user('e1', '사회복지팀'), user('e2', '운영팀')],
        disabled: [user('r1', '사회복지팀', 'resigned')],
      });
      await act(async () => { await api.handleEditDepartment(' 사회복지팀 ', ' 복지팀 '); });

      expect(batchUpdate).toHaveBeenCalledTimes(2);
      expect(batchUpdate).toHaveBeenCalledWith('users/e1', { department: '복지팀' });
      expect(batchUpdate).toHaveBeenCalledWith('users/r1', { department: '복지팀' });
      expect(batchCommit).toHaveBeenCalledTimes(1);
      expect(mockUpdateOrganization).toHaveBeenCalledWith('org-A', { departments: ['복지팀', '운영팀'] });
      expect(deps.fetchData).toHaveBeenCalled();
      expect(deps.showToast).toHaveBeenCalledWith('부서명이 수정되었습니다.', 'success');
    });

    it('소속 직원이 없으면 빈 배치를 만들거나 커밋하지 않는다', async () => {
      const { api } = setup({ employees: [] });
      await act(async () => { await api.handleEditDepartment('운영팀', '총무팀'); });
      expect(mockWriteBatch).not.toHaveBeenCalled();
      expect(batchCommit).not.toHaveBeenCalled();
      expect(mockUpdateOrganization).toHaveBeenCalledWith('org-A', { departments: ['사회복지팀', '총무팀'] });
    });

    it('같은 이름·빈 이름이면 무시하고, 이미 있는 이름으로는 바꿀 수 없다', async () => {
      const { api, deps } = setup();
      await act(async () => { await api.handleEditDepartment('운영팀', ' 운영팀 '); });
      await act(async () => { await api.handleEditDepartment('운영팀', ''); });
      expect(mockUpdateOrganization).not.toHaveBeenCalled();

      await act(async () => { await api.handleEditDepartment('운영팀', '사회복지팀'); });
      expect(deps.showToast).toHaveBeenCalledWith('이미 존재하는 부서입니다.', 'warning');
      expect(mockUpdateOrganization).not.toHaveBeenCalled();
    });
  });
});
