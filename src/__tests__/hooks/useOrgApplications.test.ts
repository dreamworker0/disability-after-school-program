/**
 * useOrgApplications — 승인/반려의 부수효과가 본 처리를 뒤집지 않아야 한다.
 *
 * 배경: `rejectOrganization` 이 성공한 뒤 관리자 알림 생성이 실패하면 예외가 바깥 catch 로
 * 새어 나가 로컬 상태 갱신이 통째로 스킵됐다. 그러면 Firestore 는 rejected 인데 화면은
 * '대기 중'으로 남고 오류 메시지도 없어서, 운영자가 같은 신청을 다시 반려하고 알림도
 * 중복 발송된다. 승인 경로도 구조가 같았다.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor, act } from '@testing-library/react';

const mockGetPending = vi.fn();
const mockGetRejected = vi.fn();
const mockRejectOrganization = vi.fn();
const mockDeleteOrganization = vi.fn();
const mockUpdateOrganization = vi.fn();
const mockRegenerateInviteCode = vi.fn().mockResolvedValue('ABC234');
const mockCreateNotification = vi.fn();
const mockGetMembersByRole = vi.fn();
const mockUpdateUser = vi.fn();

vi.mock('../../lib/firestore', () => ({
    getPendingOrganizations: (...a: unknown[]) => mockGetPending(...a),
    getRejectedOrganizations: (...a: unknown[]) => mockGetRejected(...a),
    rejectOrganization: (...a: unknown[]) => mockRejectOrganization(...a),
    deleteOrganization: (...a: unknown[]) => mockDeleteOrganization(...a),
    updateOrganization: (...a: unknown[]) => mockUpdateOrganization(...a),
    createNotification: (...a: unknown[]) => mockCreateNotification(...a),
    getOrganizationMembersByRole: (...a: unknown[]) => mockGetMembersByRole(...a),
    updateUser: (...a: unknown[]) => mockUpdateUser(...a),
    regenerateInviteCode: (...a: unknown[]) => mockRegenerateInviteCode(...a),
}));

vi.mock('../../lib/emailService', () => ({ sendApprovalEmail: vi.fn() }));
vi.mock('../../lib/ocr', () => ({ ocrDocumentVerify: vi.fn() }));
vi.mock('../../lib/logger', () => ({
    logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
}));

const showToast = vi.fn();
vi.mock('../../hooks/useToast', () => ({ useToast: () => ({ showToast }) }));

/** confirm 응답을 테스트마다 갈아끼운다 (반려는 input 형 confirm 이라 문자열을 돌려준다) */
const confirmState: { value: unknown } = { value: '서류 미비' };
vi.mock('../../hooks/useConfirm', () => ({
    useConfirm: () => ({ confirm: vi.fn().mockImplementation(async () => confirmState.value) }),
}));

import useOrgApplications from '../../hooks/useOrgApplications';

const APP = { id: 'org-1', name: '테스트 기관', applicantEmail: 'a@b.com' };

async function renderReady() {
    const rendered = renderHook(() => useOrgApplications());
    await waitFor(() => expect(rendered.result.current.loading).toBe(false));
    return rendered;
}

describe('useOrgApplications', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mockRegenerateInviteCode.mockResolvedValue('ABC234');
        confirmState.value = '서류 미비';
        mockGetPending.mockResolvedValue([APP]);
        mockGetRejected.mockResolvedValue([]);
        mockRejectOrganization.mockResolvedValue(undefined);
        mockUpdateOrganization.mockResolvedValue(undefined);
        mockDeleteOrganization.mockResolvedValue(undefined);
        mockGetMembersByRole.mockResolvedValue([{ id: 'admin-1' }]);
        mockCreateNotification.mockResolvedValue(undefined);
        mockUpdateUser.mockResolvedValue(undefined);
    });

    it('반려가 성공하면 목록에서 빼고 반려 탭으로 옮긴다', async () => {
        const { result } = await renderReady();

        await act(async () => {
            await result.current.handleReject(APP as never);
        });

        expect(result.current.applications).toHaveLength(0);
        expect(result.current.rejectedApps.map(a => a.id)).toEqual(['org-1']);
    });

    // 핵심 회귀: 알림 발송 실패가 반려 결과를 되돌리면 안 된다
    it('알림 발송이 실패해도 반려 결과는 화면에 반영된다', async () => {
        mockCreateNotification.mockRejectedValue(new Error('permission-denied'));
        const { result } = await renderReady();

        await act(async () => {
            await result.current.handleReject(APP as never);
        });

        expect(mockRejectOrganization).toHaveBeenCalledTimes(1);
        expect(result.current.applications).toHaveLength(0);
        expect(result.current.rejectedApps.map(a => a.id)).toEqual(['org-1']);
        expect(showToast).toHaveBeenCalledWith(expect.stringContaining('알림'), 'warning');
    });

    it('반려 자체가 실패하면 목록을 그대로 두고 오류를 알린다', async () => {
        mockRejectOrganization.mockRejectedValue(new Error('network'));
        const { result } = await renderReady();

        await act(async () => {
            await result.current.handleReject(APP as never);
        });

        expect(result.current.applications).toHaveLength(1);
        expect(result.current.rejectedApps).toHaveLength(0);
        expect(showToast).toHaveBeenCalledWith(expect.stringContaining('거절에 실패'), 'error');
    });

    it('승인도 알림 처리 실패에 영향받지 않는다', async () => {
        mockCreateNotification.mockRejectedValue(new Error('permission-denied'));
        const { result } = await renderReady();

        await act(async () => {
            await result.current.handleApprove(APP as never);
        });

        expect(mockUpdateOrganization).toHaveBeenCalledWith('org-1', expect.objectContaining({ status: 'approved' }));
        expect(result.current.applications).toHaveLength(0);
    });

    // 초대 코드는 서버(regenerateInviteCode 콜러블 — CSPRNG·중복 확인)가 발급한다. 클라이언트가 값을 쓰지 않는다.
    it('승인 시 초대 코드를 서버에서 먼저 발급받고, 문서에 inviteCode 를 직접 쓰지 않는다', async () => {
        const { result } = await renderReady();

        await act(async () => {
            await result.current.handleApprove(APP as never);
        });

        expect(mockRegenerateInviteCode).toHaveBeenCalledWith('org-1');
        const patch = mockUpdateOrganization.mock.calls[0][1] as Record<string, unknown>;
        expect(patch).not.toHaveProperty('inviteCode');
        expect(mockRegenerateInviteCode.mock.invocationCallOrder[0])
            .toBeLessThan(mockUpdateOrganization.mock.invocationCallOrder[0]);
    });

    it('초대 코드 발급이 실패하면 승인 상태로 바꾸지 않는다 (코드 없는 승인 기관 방지)', async () => {
        mockRegenerateInviteCode.mockRejectedValueOnce(new Error('internal'));
        const { result } = await renderReady();

        await act(async () => {
            await result.current.handleApprove(APP as never);
        });

        expect(mockUpdateOrganization).not.toHaveBeenCalled();
    });

    it('신청 기록 삭제가 실패하면 조용히 넘어가지 않는다', async () => {
        confirmState.value = true;
        mockGetRejected.mockResolvedValue([APP]);
        mockDeleteOrganization.mockRejectedValue(new Error('network'));
        const { result } = await renderReady();

        await act(async () => {
            await result.current.handleDelete(APP as never);
        });

        expect(result.current.rejectedApps).toHaveLength(1);
        expect(showToast).toHaveBeenCalledWith(expect.stringContaining('삭제에 실패'), 'error');
    });

    it('목록 조회가 실패하면 빈 화면 대신 오류를 알린다', async () => {
        mockGetPending.mockRejectedValue(new Error('permission-denied'));
        const { result } = await renderReady();

        expect(result.current.applications).toHaveLength(0);
        expect(showToast).toHaveBeenCalledWith(expect.stringContaining('불러오지 못했습니다'), 'error');
    });
});
