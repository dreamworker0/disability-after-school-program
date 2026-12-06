/**
 * useEmployeeManager — 퇴사·비활성 전환 시 계정 차단 연동 회귀 테스트
 *
 * 배경: 직원 수정 폼에서 '퇴사'로 바꾸면 disableUser(claims·토큰·계정 회수)를 부르는데,
 * 그 호출이 실패해도 로그만 남기고 status:'resigned' 를 저장했다. 화면은 '퇴사'인데 계정은
 * 살아 있어 기관 데이터에 계속 접근할 수 있었다. 지금은 차단/복구가 먼저 성공해야 저장한다.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor, act } from '@testing-library/react';

const mockUpdateUser = vi.fn();
const mockAddStatusLog = vi.fn();
const mockGetMembers = vi.fn();

vi.mock('../../lib/firestore', () => ({
    getOrganizationMembers: (...a: unknown[]) => mockGetMembers(...a),
    getOrganization: vi.fn().mockResolvedValue({ id: 'org-A', name: '기관A', inviteCode: 'ABC234' }),
    regenerateInviteCode: vi.fn(),
    updateUser: (...a: unknown[]) => mockUpdateUser(...a),
    getPreRegistered: vi.fn().mockResolvedValue([]),
    addPreRegistered: vi.fn(),
    deletePreRegistered: vi.fn(),
    addEmployeeStatusLog: (...a: unknown[]) => mockAddStatusLog(...a),
}));
const mockGetClassMatchings = vi.fn();
vi.mock('../../lib/firestore/classMatchings', () => ({
    getClassMatchings: (...a: unknown[]) => mockGetClassMatchings(...a),
    saveClassMatchings: vi.fn(),
}));

// 콜러블 이름별로 성공/실패를 바꿀 수 있게 한다.
const callableImpl: Record<string, (data: unknown) => Promise<unknown>> = {};
const mockCallableCalls: Array<{ name: string; data: unknown }> = [];
vi.mock('firebase/functions', () => ({
    getFunctions: vi.fn(),
    httpsCallable: (_f: unknown, name: string) => async (data: unknown) => {
        mockCallableCalls.push({ name, data });
        return (callableImpl[name] ?? (async () => ({ data: { success: true } })))(data);
    },
}));

const showToast = vi.fn();
vi.mock('../../hooks/useToast', () => ({ useToast: () => ({ showToast }) }));
vi.mock('../../hooks/useConfirm', () => ({ useConfirm: () => ({ confirm: vi.fn().mockResolvedValue(true) }) }));
vi.mock('../../hooks/useAuth', () => ({
    useAuth: () => ({ userData: { id: 'admin-1', organizationId: 'org-A', name: '관리자', email: 'a@x.kr' } }),
}));
vi.mock('../../hooks/employeeManager/useDepartmentManager', () => ({ useDepartmentManager: () => ({}) }));
vi.mock('../../lib/sentry', () => ({ captureError: vi.fn() }));
vi.mock('../../lib/toast', () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

import useEmployeeManager from '../../hooks/useEmployeeManager';

const EMP = { id: 'emp-1', name: '김직원', email: 'e@x.kr', role: 'employee', status: 'active' };

async function setup(member: Record<string, unknown> = EMP) {
    mockGetMembers.mockResolvedValue([member]);
    const hook = renderHook(() => useEmployeeManager());
    // waitFor 기본 1초는 전체 스위트+커버리지 병렬 실행 중 CPU 경합으로 초기 로딩이 늦을 때 넘어가
    // 간헐 실패했다(단독 실행은 통과). 5초로도 캐시가 빈 첫 실행(npm ci 직후)에선 재현돼 10초로 둔다.
    // 실제 행잉은 여전히 testTimeout(15초)이 잡는다.
    await waitFor(() => expect(hook.result.current.loading).toBe(false), { timeout: 10_000 });
    return hook;
}

async function saveWithStatus(
    hook: Awaited<ReturnType<typeof setup>>,
    member: Record<string, unknown>,
    status: string,
) {
    act(() => {
        hook.result.current.handleEditEmployee(member as never);
    });
    act(() => {
        hook.result.current.setEditForm((prev: Record<string, unknown>) => ({ ...prev, status }) as never);
    });
    await act(async () => {
        await hook.result.current.handleSaveEdit(member.id as string);
    });
}

describe('useEmployeeManager — 퇴사·비활성 처리와 계정 차단', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mockCallableCalls.length = 0;
        for (const k of Object.keys(callableImpl)) delete callableImpl[k];
        mockUpdateUser.mockResolvedValue(undefined);
        mockAddStatusLog.mockResolvedValue(undefined);
        mockGetClassMatchings.mockResolvedValue([]);
    });

    it('퇴사로 바꾸면 disableUser 성공 뒤 status 를 저장한다', async () => {
        const hook = await setup();
        await saveWithStatus(hook, EMP, 'resigned');

        expect(mockCallableCalls).toEqual([{ name: 'disableUser', data: { uid: 'emp-1' } }]);
        expect(mockUpdateUser).toHaveBeenCalledWith('emp-1', expect.objectContaining({ status: 'resigned' }));
    });

    it('disableUser 가 실패하면 status 를 저장하지 않고 실패를 알린다 (권한 잔존 방지)', async () => {
        callableImpl.disableUser = async () => { throw Object.assign(new Error('internal'), { code: 'functions/internal' }); };
        const hook = await setup();

        await saveWithStatus(hook, EMP, 'resigned');

        expect(mockUpdateUser).not.toHaveBeenCalled();
        expect(mockAddStatusLog).not.toHaveBeenCalled();
        expect(showToast).toHaveBeenCalledWith(expect.stringContaining('계정 차단에 실패'), 'error');
        // 퇴사가 확정되지 않았으므로 담당 반 재배정 흐름도 시작하지 않는다
        expect(mockGetClassMatchings).not.toHaveBeenCalled();
    });

    it('비활성으로 바꿀 때도 disableUser 실패면 저장하지 않는다', async () => {
        callableImpl.disableUser = async () => { throw new Error('permission-denied'); };
        const hook = await setup();

        await saveWithStatus(hook, EMP, 'disabled');

        expect(mockUpdateUser).not.toHaveBeenCalled();
    });

    it('퇴사자를 재직으로 되돌리면 reactivateUser 를 먼저 부르고, 실패하면 저장하지 않는다', async () => {
        const resigned = { ...EMP, status: 'resigned' };
        callableImpl.reactivateUser = async () => { throw new Error('internal'); };
        const hook = await setup(resigned);

        await saveWithStatus(hook, resigned, 'active');

        expect(mockCallableCalls.map(c => c.name)).toEqual(['reactivateUser']);
        expect(mockUpdateUser).not.toHaveBeenCalled();
        expect(showToast).toHaveBeenCalledWith(expect.stringContaining('계정 복구에 실패'), 'error');
    });

    it('휴직 전환은 계정을 차단하지 않는다 (휴직은 로그인 가능 상태)', async () => {
        const hook = await setup();
        await saveWithStatus(hook, EMP, 'on_leave');

        expect(mockCallableCalls).toEqual([]);
        expect(mockUpdateUser).toHaveBeenCalledWith('emp-1', expect.objectContaining({ status: 'on_leave' }));
    });
});
