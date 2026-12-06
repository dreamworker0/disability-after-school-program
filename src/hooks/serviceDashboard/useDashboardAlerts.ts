import { useState, useCallback } from 'react';
import { loadNotificationStats } from './loadNotificationStats';

export function useDashboardAlerts() {
    const [notifSummary, setNotifSummary] = useState<{
        total: number; read: number; unread: number; readRate: number;
    } | null>(null);
    
    const [dailyNotifStats, setDailyNotifStats] = useState<{ date: string; sent: number; read: number }[]>([]);
    
    const [notifTypeStats, setNotifTypeStats] = useState<{ type: string; count: number; color: string }[]>([]);

    const fetchAlertStats = useCallback(async () => {
        await loadNotificationStats({
            setNotifSummary,
            setDailyNotifStats,
            setNotifTypeStats,
        });
    }, []);

    return {
        notifSummary,
        dailyNotifStats,
        notifTypeStats,
        fetchAlertStats
    };
}
