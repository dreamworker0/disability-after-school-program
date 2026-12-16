/**
 * NotificationBell — 의견 답변 알림(feedback_reply)만 마크다운 서식으로 그린다.
 *
 * 답변은 운영자가 건의 관리 화면에서 마크다운으로 쓴다. 다른 알림(공지·승인 등)은 서버가 만든
 * 평문이라 별표가 들어 있어도 서식으로 바꾸지 않는다.
 * 링크 클릭이 알림 카드로 번지지 않는 것은 MarkdownText.test.tsx 가 고정한다(stopLinkPropagation).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const notificationsRef: { current: unknown[] } = { current: [] };

vi.mock('../../hooks/useAuth', () => ({ useAuth: () => ({ user: { uid: 'user-1' } }) }));
vi.mock('../../hooks/useToast', () => ({ useToast: () => ({ showToast: vi.fn() }) }));
vi.mock('../../lib/logger', () => ({ logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() } }));
vi.mock('../../lib/firestore', () => ({
    subscribeNotifications: (_uid: string, cb: (n: unknown[]) => void) => {
        cb(notificationsRef.current);
        return () => {};
    },
    markNotificationRead: vi.fn().mockResolvedValue(undefined),
    getNotifications: () => Promise.resolve(notificationsRef.current),
    deleteNotification: vi.fn().mockResolvedValue(undefined),
}));

import NotificationBell from '../../components/common/NotificationBell';

const base = { targetUid: 'user-1', read: false, createdAt: '2026-12-10T00:00:00.000Z' };

describe('NotificationBell — 답변 알림의 서식', () => {
    beforeEach(() => {
        notificationsRef.current = [
            {
                ...base,
                id: 'reply',
                type: 'feedback_reply',
                title: '의견에 답변이 도착했습니다',
                message: '**반영했습니다**\n- 첫째\n- 둘째\n[안내 보기](https://a.kr/guide)',
            },
            { ...base, id: 'notice', type: 'admin_notice', title: '공지', message: '**그대로** 보이는 공지' },
        ];
    });

    it('답변 알림은 굵게·목록·링크로 그리고, 다른 알림은 평문 그대로 둔다', async () => {
        const user = userEvent.setup();
        render(<NotificationBell />);
        await user.click(screen.getAllByRole('button')[0]);
        await waitFor(() => expect(screen.getByText('의견에 답변이 도착했습니다')).toBeTruthy());

        const replyCard = screen.getByText('의견에 답변이 도착했습니다').closest('[role="button"]') as HTMLElement;
        expect(replyCard.querySelector('strong')?.textContent).toBe('반영했습니다');
        expect(replyCard.querySelectorAll('li')).toHaveLength(2);
        const link = within(replyCard).getByRole('link', { name: '안내 보기' });
        expect(link).toHaveAttribute('href', 'https://a.kr/guide');
        expect(link).toHaveAttribute('rel', 'noopener noreferrer');

        const noticeCard = screen.getByText('공지').closest('[role="button"]') as HTMLElement;
        expect(noticeCard.querySelector('strong')).toBeNull();
        expect(noticeCard.textContent).toContain('**그대로** 보이는 공지');
    });
});
