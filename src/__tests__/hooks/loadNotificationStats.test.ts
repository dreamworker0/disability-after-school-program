import { describe, expect, it } from 'vitest';
import * as notificationStats from '../../hooks/serviceDashboard/loadNotificationStats';

describe('normalizeNotificationType', () => {
    it('차량·예약 레거시 알림 유형을 하나의 기타 알림 버킷으로 정규화한다', () => {
        const normalize = (
            notificationStats as {
                normalizeNotificationType?: (type: string) => string;
            }
        ).normalizeNotificationType;

        expect(normalize?.(['drive', 'log', 'reminder'].join('_'))).toBe('legacy_other');
        expect(normalize?.(['reservation', 'cancelled', 'maintenance'].join('_'))).toBe('legacy_other');
        expect(normalize?.('reservation_confirmed')).toBe('legacy_other');
        expect(normalize?.('maintenance')).toBe('legacy_other');
        expect(normalize?.('drive')).toBe('legacy_other');
    });

    it('현재 알림 유형은 변경하지 않는다', () => {
        const normalize = (
            notificationStats as {
                normalizeNotificationType?: (type: string) => string;
            }
        ).normalizeNotificationType;

        expect(normalize?.('admin_notice')).toBe('admin_notice');
    });
});
