/**
 * useSettings — 로딩 종료 조건 회귀 테스트
 *
 * 배경: 소속 기관이 없는 계정(기관을 고르지 않은 채 admin 화면을 보는 슈퍼관리자 등)에서
 * 설정 페이지가 스피너만 계속 돌던 문제. orgId 가 없으면 조기 return 하면서 loading 을
 * 내리지 않아 화면이 영원히 로딩 상태로 남았다.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor, act } from '@testing-library/react';

const mockGetOrganization = vi.fn();
const mockGetCustomHolidays = vi.fn();
const mockRegenerateInviteCode = vi.fn();

vi.mock('../../lib/firestore', () => ({
    getOrganization: (...args: unknown[]) => mockGetOrganization(...args),
    updateOrganization: vi.fn(),
    regenerateInviteCode: (...args: unknown[]) => mockRegenerateInviteCode(...args),
    getCustomHolidays: (...args: unknown[]) => mockGetCustomHolidays(...args),
    addCustomHoliday: vi.fn(),
    deleteCustomHoliday: vi.fn(),
}));

vi.mock('../../lib/holidayApi', () => ({
    fetchPublicHolidays: vi.fn().mockResolvedValue({}),
    groupHolidaysByMonth: vi.fn().mockReturnValue({}),
}));

const showToast = vi.fn();
vi.mock('../../hooks/useToast', () => ({
    useToast: () => ({ showToast }),
}));

vi.mock('../../hooks/useConfirm', () => ({
    useConfirm: () => ({ confirm: vi.fn().mockResolvedValue(true) }),
}));

// 각 테스트가 인증 상태를 갈아끼울 수 있게 가변 참조로 둔다.
const authState: { userData: { organizationId?: string } | null; loading: boolean } = {
    userData: null,
    loading: false,
};
vi.mock('../../hooks/useAuth', () => ({
    useAuth: () => authState,
}));

import useSettings from '../../hooks/useSettings';

describe('useSettings — 로딩 종료', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mockGetOrganization.mockResolvedValue({ name: '테스트 기관' });
        mockGetCustomHolidays.mockResolvedValue([]);
        mockRegenerateInviteCode.mockResolvedValue('NEWCODE1');
        authState.userData = null;
        authState.loading = false;
    });

    it('소속 기관이 없으면 로딩을 끝낸다 (스피너 무한 회전 방지)', async () => {
        authState.userData = { organizationId: undefined };

        const { result } = renderHook(() => useSettings());

        await waitFor(() => expect(result.current.loading).toBe(false));
        expect(result.current.orgId).toBeUndefined();
        expect(mockGetOrganization).not.toHaveBeenCalled();
    });

    it('인증 정보가 아직 로딩 중이면 로딩 상태를 유지한다', async () => {
        authState.userData = null;
        authState.loading = true;

        const { result } = renderHook(() => useSettings());

        // orgId 가 잠깐 비어 보이는 것뿐이므로 "기관 없음"으로 단정하면 안 된다.
        await new Promise(r => setTimeout(r, 0));
        expect(result.current.loading).toBe(true);
    });

    it('기관이 있으면 설정을 불러온 뒤 로딩을 끝낸다', async () => {
        authState.userData = { organizationId: 'org-1' };

        const { result } = renderHook(() => useSettings());

        await waitFor(() => expect(result.current.loading).toBe(false));
        expect(mockGetOrganization).toHaveBeenCalledWith('org-1');
        expect(result.current.form.name).toBe('테스트 기관');
    });

    it('기관 조회가 실패해도 로딩을 끝낸다', async () => {
        authState.userData = { organizationId: 'org-1' };
        mockGetOrganization.mockRejectedValue(new Error('permission-denied'));

        const { result } = renderHook(() => useSettings());

        await waitFor(() => expect(result.current.loading).toBe(false));
    });

    // 재발급이 실패하면 화면의 초대 코드는 예전 값 그대로라 실패가 전혀 드러나지 않는다.
    // 기존 코드가 무효화된 줄 알고 새 코드를 배포하면 직원이 가입하지 못한다.
    describe('초대 코드 재발급', () => {
        it('성공하면 새 코드로 갱신하고 알린다', async () => {
            authState.userData = { organizationId: 'org-1' };
            const { result } = renderHook(() => useSettings());
            await waitFor(() => expect(result.current.loading).toBe(false));

            await act(async () => { await result.current.handleRegenCode(); });

            expect(result.current.org?.inviteCode).toBe('NEWCODE1');
            expect(showToast).toHaveBeenCalledWith(expect.stringContaining('재발급'), 'success');
        });

        it('실패하면 조용히 넘어가지 않고 기존 코드가 유효함을 알린다', async () => {
            authState.userData = { organizationId: 'org-1' };
            mockRegenerateInviteCode.mockRejectedValue(new Error('permission-denied'));
            const { result } = renderHook(() => useSettings());
            await waitFor(() => expect(result.current.loading).toBe(false));

            await act(async () => { await result.current.handleRegenCode(); });

            expect(showToast).toHaveBeenCalledWith(expect.stringContaining('실패'), 'error');
        });
    });
});
