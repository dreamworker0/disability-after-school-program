/**
 * useEmployeeManager — 직원 관리 화면의 목록·역할·상태·인수인계·초대 코드 흐름
 *
 * 퇴사·비활성 ↔ 계정 차단 연동은 useEmployeeManager.test.ts 가 고정한다. 여기선 나머지 흐름:
 * - 목록: 활성/비활성 분리·정렬, 통합 목록·검색·통계, 재배정 후보
 * - 역할: 본인 역할 변경 금지, 마지막 관리자 강등 금지 (수정 폼·역할 select 두 경로)
 * - 상태 저장: 휴직/재직 필드, 상태 변경 감사 로그
 * - 퇴사 후 담당 반 재배정(인수인계) 모달 열기·저장
 * - 비활성화·재활성화·사전 등록 취소·직원 추가, 초대 코드 복사·재발급
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor, act } from '@testing-library/react';
import type React from 'react';
import type { User } from '../../types/user';
import type { ClassMatching } from '../../types/classMatching';

const mockGetMembers = vi.fn();
const mockGetOrg = vi.fn();
const mockGetPreRegistered = vi.fn();
const mockUpdateUser = vi.fn();
const mockAddStatusLog = vi.fn();
const mockAddPreRegistered = vi.fn();
const mockDeletePreRegistered = vi.fn();
const mockRegenerateInviteCode = vi.fn();
vi.mock('../../lib/firestore', () => ({
    getOrganizationMembers: (...a: unknown[]) => mockGetMembers(...a),
    getOrganization: (...a: unknown[]) => mockGetOrg(...a),
    getPreRegistered: (...a: unknown[]) => mockGetPreRegistered(...a),
    regenerateInviteCode: (...a: unknown[]) => mockRegenerateInviteCode(...a),
    updateUser: (...a: unknown[]) => mockUpdateUser(...a),
    addPreRegistered: (...a: unknown[]) => mockAddPreRegistered(...a),
    deletePreRegistered: (...a: unknown[]) => mockDeletePreRegistered(...a),
    addEmployeeStatusLog: (...a: unknown[]) => mockAddStatusLog(...a),
}));
const mockGetClassMatchings = vi.fn();
const mockSaveClassMatchings = vi.fn();
vi.mock('../../lib/firestore/classMatchings', () => ({
    getClassMatchings: (...a: unknown[]) => mockGetClassMatchings(...a),
    saveClassMatchings: (...a: unknown[]) => mockSaveClassMatchings(...a),
}));
vi.mock('firebase/firestore', () => ({ serverTimestamp: () => 'SERVER_TS' }));

const callableImpl: Record<string, (data: unknown) => Promise<unknown>> = {};
const callableCalls: Array<{ name: string; data: unknown }> = [];
vi.mock('firebase/functions', () => ({
    getFunctions: vi.fn(),
    httpsCallable: (_f: unknown, name: string) => async (data: unknown) => {
        callableCalls.push({ name, data });
        return (callableImpl[name] ?? (async () => ({ data: { success: true } })))(data);
    },
}));

const showToast = vi.fn();
vi.mock('../../hooks/useToast', () => ({ useToast: () => ({ showToast }) }));
const mockConfirm = vi.fn();
vi.mock('../../hooks/useConfirm', () => ({ useConfirm: () => ({ confirm: mockConfirm }) }));
vi.mock('../../hooks/useAuth', () => ({
    useAuth: () => ({ userData: { id: 'admin-1', organizationId: 'org-A', name: '관리자', email: 'a@x.kr' } }),
}));
vi.mock('../../hooks/employeeManager/useDepartmentManager', () => ({ useDepartmentManager: () => ({}) }));
vi.mock('../../lib/sentry', () => ({ captureError: vi.fn() }));
vi.mock('../../lib/toast', () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

import useEmployeeManager from '../../hooks/useEmployeeManager';
import { buildInviteLink } from '../../lib/serviceUrl';

const user = (id: string, name: string, extra: Partial<User> = {}): User => ({
    id, name, email: `${id}@x.kr`, role: 'employee', organizationId: 'org-A', status: 'active', ...extra,
});
const ADMIN_SELF = user('admin-1', '관리자', { role: 'admin' });
const ADMIN_2 = user('admin-2', '부관리자', { role: 'admin' });
const EMP_B = user('emp-b', '박직원');
const EMP_A = user('emp-a', '김직원', { status: 'on_leave' });
const RESIGNED = user('emp-r', '최퇴사', { status: 'resigned' });
const DISABLED = user('emp-d', '이비활성', { status: 'disabled' });
const SUPER = user('super', '플랫폼', { role: 'superAdmin' });
const PRE = { id: 'pre-1', name: '정예정', email: 'pre@x.kr' };

const matching = (id: string, group: string, staff: { staffId: string; staffIds?: string[] }): ClassMatching => ({
    id, organizationId: 'org-A', yearMonth: '2026-10', group, beneficiaryId: `b-${id}`, ...staff,
});

const formEvent = () => ({ preventDefault: vi.fn() }) as unknown as React.FormEvent<HTMLFormElement>;

// 초기 로딩 대기 한도. 목 데이터라 실제로는 즉시 끝나지만, 캐시가 빈 첫 실행(npm ci 직후)·커버리지 병렬
// 실행에서 워커가 밀려 5초를 넘긴 적이 있다(재현 확인). 실제 행잉은 testTimeout(15초)이 잡는다.
const LOADING_TIMEOUT = 10_000;

async function setup(members: User[] = [EMP_B, ADMIN_SELF, EMP_A, RESIGNED, DISABLED, SUPER, ADMIN_2]) {
    mockGetMembers.mockResolvedValue(members);
    const hook = renderHook(() => useEmployeeManager());
    await waitFor(() => expect(hook.result.current.loading).toBe(false), { timeout: LOADING_TIMEOUT });
    return hook;
}

type Hook = Awaited<ReturnType<typeof setup>>;

async function saveEdit(hook: Hook, member: User, patch: Record<string, unknown>) {
    act(() => hook.result.current.handleEditEmployee(member));
    act(() => hook.result.current.setEditForm(prev => ({ ...prev, ...patch })));
    await act(async () => {
        await hook.result.current.handleSaveEdit(member.id);
    });
}

beforeEach(() => {
    vi.clearAllMocks();
    callableCalls.length = 0;
    for (const k of Object.keys(callableImpl)) delete callableImpl[k];
    mockGetOrg.mockResolvedValue({ id: 'org-A', name: '기관A', inviteCode: 'ABC234', departments: [] });
    mockGetPreRegistered.mockResolvedValue([PRE]);
    mockUpdateUser.mockResolvedValue(undefined);
    mockAddStatusLog.mockResolvedValue(undefined);
    mockAddPreRegistered.mockResolvedValue(undefined);
    mockDeletePreRegistered.mockResolvedValue(undefined);
    mockGetClassMatchings.mockResolvedValue([]);
    mockSaveClassMatchings.mockResolvedValue(undefined);
    mockConfirm.mockResolvedValue(true);
});

describe('목록·통계', () => {
    it('플랫폼 관리자는 빼고, 재직(휴직 포함)은 관리자 먼저·이름순, 퇴사·비활성은 이름순으로 나눈다', async () => {
        const hook = await setup();
        const r = hook.result.current;
        expect(r.employees.map(e => e.id)).toEqual(['admin-1', 'admin-2', 'emp-a', 'emp-b']);
        expect(r.disabledEmployees.map(e => e.id)).toEqual(['emp-d', 'emp-r']);
        expect(r.admins).toHaveLength(2);
        expect(r.regularEmployees).toHaveLength(2);
    });

    it('통합 목록은 재직 → 가입 대기 → 비활성 순이고 상태를 붙이며, 통계가 맞는다', async () => {
        const hook = await setup();
        const r = hook.result.current;
        expect(r.unifiedList.map(m => [m.id, m.memberStatus])).toEqual([
            ['admin-1', 'active'], ['admin-2', 'active'], ['emp-a', 'on_leave'], ['emp-b', 'active'],
            ['pre-1', 'pending'],
            ['emp-d', 'disabled'], ['emp-r', 'resigned'],
        ]);
        expect(r.stats).toEqual({ total: 7, active: 4, pending: 1, disabled: 2, admins: 2, regularEmployees: 2 });
    });

    it('검색은 이름·이메일을 대소문자 무시로 찾고, 통합 목록에도 적용된다', async () => {
        const hook = await setup();
        act(() => hook.result.current.setSearchQuery('EMP-B@'));
        expect(hook.result.current.filteredEmployees.map(e => e.id)).toEqual(['emp-b']);
        act(() => hook.result.current.setSearchQuery('정예'));
        expect(hook.result.current.filteredUnifiedList.map(m => m.id)).toEqual(['pre-1']);
        act(() => hook.result.current.setSearchQuery('  '));
        expect(hook.result.current.filteredUnifiedList).toHaveLength(7);
    });

    it('불러오기에 실패하면 로딩을 끝내고 실패를 알린다', async () => {
        const { toast } = await import('../../lib/toast');
        mockGetMembers.mockRejectedValue(new Error('permission-denied'));
        const hook = renderHook(() => useEmployeeManager());
        await waitFor(() => expect(hook.result.current.loading).toBe(false), { timeout: LOADING_TIMEOUT });
        expect(toast.error).toHaveBeenCalledWith(expect.stringContaining('직원 정보를 불러오지 못했습니다'));
        expect(hook.result.current.employees).toEqual([]);
    });
});

describe('역할 변경 보호', () => {
    it('역할 select: 본인 역할은 바꿀 수 없고 원래 값으로 되돌리려 다시 불러온다', async () => {
        const hook = await setup();
        const loads = mockGetMembers.mock.calls.length;
        await act(async () => {
            await hook.result.current.handleChangeRole(ADMIN_SELF, 'employee');
        });
        expect(showToast).toHaveBeenCalledWith('자신의 역할은 변경할 수 없습니다.', 'warning');
        expect(mockUpdateUser).not.toHaveBeenCalled();
        expect(mockGetMembers.mock.calls.length).toBe(loads + 1);
    });

    it('역할 select: 마지막 관리자는 강등할 수 없다', async () => {
        const hook = await setup([ADMIN_SELF, EMP_B, user('admin-x', '유일관리', { role: 'admin' })].slice(1));
        await act(async () => {
            await hook.result.current.handleChangeRole(user('admin-x', '유일관리', { role: 'admin' }), 'employee');
        });
        expect(showToast).toHaveBeenCalledWith('관리자는 최소 1명이 있어야 합니다.', 'warning');
        expect(mockUpdateUser).not.toHaveBeenCalled();
    });

    it('역할 select: 관리자가 둘 이상이면 다른 관리자를 강등할 수 있다', async () => {
        const hook = await setup();
        await act(async () => {
            await hook.result.current.handleChangeRole(ADMIN_2, 'employee');
        });
        expect(mockUpdateUser).toHaveBeenCalledWith('admin-2', { role: 'employee' });
    });

    it('수정 폼: 본인 역할 변경·마지막 관리자 강등을 막는다', async () => {
        const hook = await setup();
        await saveEdit(hook, ADMIN_SELF, { role: 'employee' });
        expect(showToast).toHaveBeenCalledWith('자신의 역할은 변경할 수 없습니다.', 'warning');

        const solo = await setup([user('admin-x', '유일관리', { role: 'admin' }), EMP_B]);
        await saveEdit(solo, user('admin-x', '유일관리', { role: 'admin' }), { role: 'employee' });
        expect(showToast).toHaveBeenCalledWith('관리자는 최소 1명이 있어야 합니다.', 'warning');
        expect(mockUpdateUser).not.toHaveBeenCalled();
    });
});

describe('수정 저장 — 상태별 필드와 감사 로그', () => {
    it('휴직: 사유(trim)·휴직 시각을 저장하고, 상태 변경 감사 로그를 남긴 뒤 폼을 닫는다', async () => {
        const hook = await setup();
        await saveEdit(hook, EMP_B, { name: ' 박직원 ', status: 'on_leave', leaveReason: ' 육아휴직 ' });

        expect(callableCalls).toEqual([]); // 휴직은 계정을 막지 않는다
        expect(mockUpdateUser).toHaveBeenCalledWith('emp-b', expect.objectContaining({
            name: '박직원', status: 'on_leave', leaveReason: '육아휴직', onLeaveAt: 'SERVER_TS',
        }));
        expect(mockAddStatusLog).toHaveBeenCalledWith('org-A', expect.objectContaining({
            employeeId: 'emp-b', previousStatus: 'active', newStatus: 'on_leave', reason: '육아휴직',
            changedByUid: 'admin-1', changedByName: '관리자',
        }));
        expect(hook.result.current.editingId).toBeNull();
        expect(showToast).toHaveBeenCalledWith('직원 정보가 수정되었습니다.', 'success');
    });

    it('휴직 → 재직: 휴직·퇴사 시각을 비운다', async () => {
        const hook = await setup();
        await saveEdit(hook, EMP_A, { status: 'active' });
        expect(mockUpdateUser).toHaveBeenCalledWith('emp-a', expect.objectContaining({ status: 'active', onLeaveAt: null, resignedAt: null }));
        expect(mockAddStatusLog).toHaveBeenCalledWith('org-A', expect.objectContaining({ previousStatus: 'on_leave', newStatus: 'active', reason: '' }));
    });

    it('상태가 그대로면 감사 로그를 남기지 않는다 (이름·직급만 수정)', async () => {
        const hook = await setup();
        await saveEdit(hook, EMP_B, { position: ' 팀장 ' });
        expect(mockUpdateUser).toHaveBeenCalledWith('emp-b', expect.objectContaining({ position: '팀장', status: 'active' }));
        expect(mockAddStatusLog).not.toHaveBeenCalled();
    });

    it('목록에 없는 직원 id 면 아무것도 하지 않는다', async () => {
        const hook = await setup();
        await act(async () => {
            await hook.result.current.handleSaveEdit('nobody');
        });
        expect(mockUpdateUser).not.toHaveBeenCalled();
    });
});

describe('퇴사 후 담당 반 재배정(인수인계)', () => {
    it('이번 달 담당 반(주·부 담당 모두)이 있으면 재배정 모달을 연다 — 반 없는 매칭·남의 반은 제외', async () => {
        mockGetClassMatchings.mockResolvedValue([
            matching('m1', 'A', { staffId: 'emp-b' }),
            matching('m2', 'B', { staffId: 'other', staffIds: ['other', 'emp-b'] }),
            matching('m3', '', { staffId: 'emp-b' }),
            matching('m4', 'C', { staffId: 'other' }),
        ]);
        const hook = await setup();
        await saveEdit(hook, EMP_B, { status: 'resigned' });

        expect(mockUpdateUser).toHaveBeenCalledWith('emp-b', expect.objectContaining({ status: 'resigned', resignedAt: 'SERVER_TS' }));
        expect(hook.result.current.handoverStaff).toEqual({ id: 'emp-b', name: '박직원' });
        expect(hook.result.current.handoverMatchings.map(m => m.id)).toEqual(['m1', 'm2']);
        // 후보: 재직(휴직 제외) 직원 중 퇴사자 본인 제외. 이름 해석용 전체는 활성+비활성
        expect(hook.result.current.handoverCandidates.map(e => e.id)).toEqual(['admin-1', 'admin-2']);
        expect(hook.result.current.handoverAllStaffs).toHaveLength(6);
    });

    it('담당 반이 없으면 모달을 열지 않는다', async () => {
        const hook = await setup();
        await saveEdit(hook, EMP_B, { status: 'resigned' });
        expect(mockGetClassMatchings).toHaveBeenCalled();
        expect(hook.result.current.handoverStaff).toBeNull();
    });

    it('이미 퇴사였던 직원을 다시 저장하면 재배정 조회를 하지 않는다', async () => {
        const hook = await setup();
        await saveEdit(hook, RESIGNED, { position: '전 직급' });
        expect(mockGetClassMatchings).not.toHaveBeenCalled();
    });

    it('재배정 저장: 선택한 반만 후임 담당자로 바꾸고(첫 번째가 주 담당) 모달을 닫는다', async () => {
        mockGetClassMatchings.mockResolvedValue([
            matching('m1', 'A', { staffId: 'emp-b' }),
            matching('m2', 'B', { staffId: 'emp-b' }),
        ]);
        const hook = await setup();
        await saveEdit(hook, EMP_B, { status: 'resigned' });

        await act(async () => {
            await hook.result.current.handleHandoverSave({ A: ['admin-2', 'admin-1'] });
        });

        expect(mockSaveClassMatchings).toHaveBeenCalledWith('org-A', [
            expect.objectContaining({ id: 'm1', staffIds: ['admin-2', 'admin-1'], staffId: 'admin-2' }),
        ]);
        expect(showToast).toHaveBeenCalledWith('담당 반이 재배정되었습니다.', 'success');
        expect(hook.result.current.handoverStaff).toBeNull();
        expect(hook.result.current.handoverSaving).toBe(false);
    });

    it('재배정 저장이 실패해도 저장 중 상태가 풀려 모달이 잠기지 않는다', async () => {
        mockGetClassMatchings.mockResolvedValue([matching('m1', 'A', { staffId: 'emp-b' })]);
        mockSaveClassMatchings.mockRejectedValue(new Error('permission-denied'));
        const hook = await setup();
        await saveEdit(hook, EMP_B, { status: 'resigned' });

        await act(async () => {
            await hook.result.current.handleHandoverSave({ A: [] });
        });

        expect(hook.result.current.handoverSaving).toBe(false);
        expect(hook.result.current.handoverStaff).not.toBeNull(); // 실패 시 모달 유지
    });

    it('닫기는 재배정 상태를 비운다', async () => {
        mockGetClassMatchings.mockResolvedValue([matching('m1', 'A', { staffId: 'emp-b' })]);
        const hook = await setup();
        await saveEdit(hook, EMP_B, { status: 'resigned' });
        act(() => hook.result.current.closeHandover());
        expect(hook.result.current.handoverStaff).toBeNull();
        expect(hook.result.current.handoverMatchings).toEqual([]);
    });
});

describe('비활성화·재활성화·사전 등록', () => {
    it('비활성화: 본인은 막는다', async () => {
        const hook = await setup();
        await act(async () => {
            await hook.result.current.handleDeleteEmployee(ADMIN_SELF);
        });
        expect(showToast).toHaveBeenCalledWith('자기 자신은 비활성화할 수 없습니다.', 'warning');
        expect(mockConfirm).not.toHaveBeenCalled();
    });

    it('비활성화: 확인 후 계정 차단 → 감사 로그 → 안내', async () => {
        const hook = await setup();
        await act(async () => {
            await hook.result.current.handleDeleteEmployee(EMP_B);
        });
        expect(callableCalls).toEqual([{ name: 'disableUser', data: { uid: 'emp-b' } }]);
        expect(mockAddStatusLog).toHaveBeenCalledWith('org-A', expect.objectContaining({ newStatus: 'disabled', reason: '직원 비활성화 처리' }));
        expect(showToast).toHaveBeenCalledWith('직원이 비활성화되었습니다.', 'success');
    });

    it('비활성화: 확인을 취소하면 아무것도 하지 않는다', async () => {
        mockConfirm.mockResolvedValue(false);
        const hook = await setup();
        await act(async () => {
            await hook.result.current.handleDeleteEmployee(EMP_B);
        });
        expect(callableCalls).toEqual([]);
    });

    it('비활성화: 서버가 사유를 주면 그 문구를 그대로 보여주고 감사 로그는 남기지 않는다', async () => {
        callableImpl.disableUser = async () => { throw new Error('마지막 관리자는 비활성화할 수 없습니다.'); };
        const hook = await setup();
        await act(async () => {
            await hook.result.current.handleDeleteEmployee(EMP_B);
        });
        expect(showToast).toHaveBeenCalledWith('마지막 관리자는 비활성화할 수 없습니다.', 'error');
        expect(mockAddStatusLog).not.toHaveBeenCalled();
    });

    it('재활성화: 서버 복구(reactivateUser)만 호출하고 클라이언트에서 상태를 쓰지 않는다', async () => {
        const hook = await setup();
        await act(async () => {
            await hook.result.current.handleRestoreEmployee(DISABLED);
        });
        expect(callableCalls).toEqual([{ name: 'reactivateUser', data: { uid: 'emp-d' } }]);
        expect(mockUpdateUser).not.toHaveBeenCalled();
        expect(mockAddStatusLog).toHaveBeenCalledWith('org-A', expect.objectContaining({ previousStatus: 'disabled', newStatus: 'active' }));
        expect(showToast).toHaveBeenCalledWith('직원이 활성화되었습니다.', 'success');
    });

    it('재활성화: 복구가 실패하면 감사 로그를 남기지 않는다', async () => {
        callableImpl.reactivateUser = async () => { throw new Error('internal'); };
        const hook = await setup();
        await act(async () => {
            await hook.result.current.handleRestoreEmployee(DISABLED);
        });
        expect(mockAddStatusLog).not.toHaveBeenCalled();
        expect(showToast).toHaveBeenCalledWith('활성화에 실패했습니다.', 'error');
    });

    it('사전 등록 취소: 확인 후 삭제하고 다시 불러온다', async () => {
        const hook = await setup();
        await act(async () => {
            await hook.result.current.handleDeletePreRegistered('pre-1');
        });
        expect(mockDeletePreRegistered).toHaveBeenCalledWith('org-A', 'pre-1');
        expect(showToast).toHaveBeenCalledWith('사전 등록이 취소되었습니다.', 'success');
    });

    it('직원 추가: 이름이 비면 무시하고, 있으면 사전 등록 후 폼을 비우고 닫는다', async () => {
        const hook = await setup();
        await act(async () => {
            await hook.result.current.handleAddEmployee(formEvent());
        });
        expect(mockAddPreRegistered).not.toHaveBeenCalled();

        act(() => {
            hook.result.current.setShowAddForm(true);
            hook.result.current.setNewEmployee({ name: '신입', email: 'new@x.kr' });
        });
        await act(async () => {
            await hook.result.current.handleAddEmployee(formEvent());
        });
        expect(mockAddPreRegistered).toHaveBeenCalledWith('org-A', { name: '신입', email: 'new@x.kr' });
        expect(hook.result.current.newEmployee).toEqual({ name: '', email: '' });
        expect(hook.result.current.showAddForm).toBe(false);
    });
});

describe('초대 코드', () => {
    it('링크 복사: 초대 링크를 클립보드에 쓰고 복사됨 상태를 표시한다', async () => {
        const writeText = vi.fn().mockResolvedValue(undefined);
        Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
        const hook = await setup();
        await act(async () => {
            await hook.result.current.handleCopyInviteCode('link');
        });
        expect(writeText).toHaveBeenCalledWith(buildInviteLink('ABC234'));
        expect(hook.result.current.copiedType).toBe('link');
    });

    it('클립보드 API 가 막히면 textarea + execCommand 로 복사한다', async () => {
        Object.defineProperty(navigator, 'clipboard', { value: { writeText: vi.fn().mockRejectedValue(new Error('denied')) }, configurable: true });
        const execCommand = vi.fn().mockReturnValue(true);
        Object.defineProperty(document, 'execCommand', { value: execCommand, configurable: true });
        const hook = await setup();
        await act(async () => {
            await hook.result.current.handleCopyInviteCode('code');
        });
        expect(execCommand).toHaveBeenCalledWith('copy');
        expect(hook.result.current.copiedType).toBe('code');
        expect(document.querySelector('textarea')).toBeNull(); // 임시 요소 정리
    });

    it('재발급: 확인하면 새 코드로 바꾸고, 취소하면 그대로 둔다', async () => {
        mockRegenerateInviteCode.mockResolvedValue('NEW789');
        const hook = await setup();

        mockConfirm.mockResolvedValueOnce(false);
        await act(async () => {
            await hook.result.current.handleRegenerateCode();
        });
        expect(mockRegenerateInviteCode).not.toHaveBeenCalled();

        await act(async () => {
            await hook.result.current.handleRegenerateCode();
        });
        expect(mockRegenerateInviteCode).toHaveBeenCalledWith('org-A');
        expect(hook.result.current.organization?.inviteCode).toBe('NEW789');
        expect(hook.result.current.regenerating).toBe(false);
    });
});
