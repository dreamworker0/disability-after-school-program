import { useState, useMemo, useCallback } from 'react';
import type { SortKey } from '../../components/superAdmin/dashboard/dashboardUtils';
import type { OrgStat } from '../serviceDashboard/types';

export function useDashboardSort(topOrgs: OrgStat[]) {
    const [orgPage, setOrgPage] = useState(0);
    const [sortKey, setSortKey] = useState<SortKey>('records');
    const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');

    const sortedOrgs = useMemo(() => {
        const list = [...topOrgs];
        const dir = sortDir === 'asc' ? 1 : -1;
        list.sort((a, b) => {
            if (sortKey === 'name') {
                return dir * (a.name || '').localeCompare(b.name || '', 'ko');
            }
            if (sortKey === 'lastRecordDate') {
                const ta = a.lastRecordDate ? a.lastRecordDate.getTime() : 0;
                const tb = b.lastRecordDate ? b.lastRecordDate.getTime() : 0;
                return dir * (ta - tb);
            }
            return dir * ((a[sortKey as keyof OrgStat] as number) || 0) - ((b[sortKey as keyof OrgStat] as number) || 0);
        });
        return list;
    }, [topOrgs, sortKey, sortDir]);

    const handleSort = useCallback((key: SortKey) => {
        setSortKey((prev: SortKey) => {
            if (prev === key) {
                setSortDir(d => d === 'asc' ? 'desc' : 'asc');
            } else {
                setSortDir('desc');
            }
            return key;
        });
        setOrgPage(0);
    }, []);

    const sortIndicator = useCallback((key: SortKey) => {
        if (sortKey !== key) return null;
        return sortDir === 'asc' ? '▲' : '▼';
    }, [sortKey, sortDir]);

    return {
        orgPage,
        setOrgPage,
        sortKey,
        sortDir,
        sortedOrgs,
        handleSort,
        sortIndicator
    };
}
