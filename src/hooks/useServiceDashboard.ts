import { useState, useEffect, useCallback } from 'react';
import { doc, getDoc } from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import { db, firebaseFunctions } from '../lib/firebase';
import { useDashboardSort } from './serviceDashboard/useDashboardSort';
import { useDashboardAlerts } from './serviceDashboard/useDashboardAlerts';
import { useDashboardCacheState } from './serviceDashboard/useDashboardCacheState';
import { logger } from '../lib/logger';

export default function useServiceDashboard(orgFilterId: string = 'ALL') {
    const [loading, setLoading] = useState(true);

    const cacheState = useDashboardCacheState();
    const alertsState = useDashboardAlerts();
    const sortState = useDashboardSort(cacheState.topOrgs);

    // cacheState/alertsState 객체는 렌더마다 새로 만들어지므로 deps에 넣으면
    // loadAllStats → effect → setState → 재렌더로 이어지는 무한 재조회 루프가 생긴다.
    // 안정적인(useCallback([])) 내부 콜백만 꺼내서 의존한다.
    const { applyCacheDocuments } = cacheState;
    const { fetchAlertStats } = alertsState;

    const loadAllStats = useCallback(async (isBackground = false) => {
        if (!isBackground) setLoading(true);
        try {
            const isAll = orgFilterId === 'ALL';
            const statsDocName = isAll ? 'dashboardStats' : `dashboardStats_${orgFilterId}`;
            const timeSeriesDocName = isAll ? 'dashboardTimeSeries' : `dashboardTimeSeries_${orgFilterId}`;
            const orgRankingsDocName = 'dashboardOrgRankings';

            const [statsDoc, timeSeriesDoc, orgRankingsDoc] = await Promise.all([
                getDoc(doc(db, 'system', statsDocName)),
                getDoc(doc(db, 'system', timeSeriesDocName)),
                getDoc(doc(db, 'system', orgRankingsDocName)),
            ]);

            const noneExists = !statsDoc.exists() && !timeSeriesDoc.exists() && (orgRankingsDoc ? !orgRankingsDoc.exists() : true);
            if (noneExists && isAll) {
                console.info('[Dashboard] 캐시 문서가 없습니다. 자동으로 초기 통계를 생성합니다...');
                try {
                    const refreshFn = httpsCallable(firebaseFunctions, 'refreshDashboardStats');
                    await refreshFn();
                    const [s2, ts2, r2] = await Promise.all([
                        getDoc(doc(db, 'system', statsDocName)),
                        getDoc(doc(db, 'system', timeSeriesDocName)),
                        getDoc(doc(db, 'system', orgRankingsDocName)),
                    ]);
                    applyCacheDocuments(s2, ts2, r2);
                    console.info('[Dashboard] 초기 시딩 완료');
                } catch (seedErr) {
                    logger.error('[Dashboard] 자동 초기 시딩 실패:', seedErr);
        }
            } else {
                applyCacheDocuments(statsDoc, timeSeriesDoc, orgRankingsDoc);
            }

            await fetchAlertStats();

            sessionStorage.setItem(`svc_dashboard_cache_time_${orgFilterId}`, Date.now().toString());
        } finally {
            if (!isBackground) setLoading(false);
        }
    }, [applyCacheDocuments, fetchAlertStats, orgFilterId]);

    useEffect(() => {
        const cachedTime = sessionStorage.getItem(`svc_dashboard_cache_time_${orgFilterId}`);
        const now = Date.now();

        const isBackground = cachedTime && (now - parseInt(cachedTime) < 5 * 60 * 1000);
        if (isBackground) {
            setLoading(false);
        }

        loadAllStats(!!isBackground);
    }, [loadAllStats, orgFilterId]);

    const refreshServerStats = async () => {
        setLoading(true);
        try {
            const refreshFn = httpsCallable(firebaseFunctions, 'refreshDashboardStats');
            await refreshFn();
            await loadAllStats(false);
        } catch (err) {
            logger.error('[Dashboard] 서버 갱신 실패:', err);
        throw err;
        } finally {
            setLoading(false);
        }
    };

    return {
        loading,
        loadAllStats,
        refreshServerStats,
        ...cacheState,
        ...alertsState,
        ...sortState,
    };
}
