/**
 * NotificationBell 실패 처리 회귀 테스트.
 *
 * `handleMarkRead` 에는 try/catch 가 아예 없었다. 실패하면 unhandled rejection 이 되고
 * 전역 핸들러(lib/firebase.ts)가 permission-denied 를 조용히 삼켜, 사용자에게는
 * "눌러도 안 읽힘"으로만 보였다. 삭제도 로그만 남기고 끝났다.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import React from 'react';

const showToast = vi.fn();
const mockMarkRead = vi.fn();
const mockDeleteNotification = vi.fn();
const mockGetNotifications = vi.fn();
const notificationsRef: { current: unknown[] } = { current: [] };

vi.mock('../../hooks/useAuth', () => ({
    useAuth: () => ({ user: { uid: 'user-1' } }),
}));
vi.mock('../../hooks/useToast', () => ({ useToast: () => ({ showToast }) }));
vi.mock('../../lib/logger', () => ({
    logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
}));
vi.mock('../../lib/firestore', () => ({
    subscribeNotifications: (_uid: string, cb: (n: unknown[]) => void) => {
        cb(notificationsRef.current);
        return () => {};
    },
    markNotificationRead: (...a: unknown[]) => mockMarkRead(...a),
    getNotifications: (...a: unknown[]) => mockGetNotifications(...a),
    deleteNotification: (...a: unknown[]) => mockDeleteNotification(...a),
}));

import NotificationBell from '../../components/common/NotificationBell';

const NOTIF = {
    id: 'n-1',
    targetUid: 'user-1',
    type: 'admin_notice',
    title: '공지',
    message: '내용',
    read: false,
    createdAt: '2026-08-17T00:00:00.000Z',
};

describe('NotificationBell — 실패를 사용자에게 알린다', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        notificationsRef.current = [NOTIF];
        mockMarkRead.mockResolvedValue(undefined);
        mockDeleteNotification.mockResolvedValue(undefined);
        mockGetNotifications.mockResolvedValue([NOTIF]);
    });

    it('알림 삭제가 실패하면 토스트로 알린다', async () => {
        mockDeleteNotification.mockRejectedValue(new Error('permission-denied'));
        const user = userEvent.setup();
        render(<NotificationBell />);

        // 벨을 눌러 목록을 연다
        await user.click(screen.getAllByRole('button')[0]);
        await waitFor(() => expect(screen.getByText('공지')).toBeTruthy());

        const deleteButton = screen.getByRole('button', { name: /삭제/ });
        await user.click(deleteButton);

        await waitFor(() =>
            expect(showToast).toHaveBeenCalledWith(expect.stringContaining('삭제'), 'error')
        );
    });
});
