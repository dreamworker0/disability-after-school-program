/**
 * useEmployeeMenuPermissions — 현재 사용자가 접근 가능한 관리자 메뉴 권한 조회.
 *
 * - admin / superAdmin: 모든 메뉴 'write'
 * - employee: 조직의 employeeMenuPermissions 맵에 따라 결정. 키 누락 = 'none'
 * - alwaysAdminOnly 메뉴는 직원에게는 강제로 'none'
 */
import { useEffect, useState, useMemo } from 'react';
import { doc, onSnapshot } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { useAuth } from './useAuth';
import {
    ADMIN_MENU_REGISTRY,
    type AdminMenuDef,
    type AdminMenuKey,
    type EmployeeMenuPermission,
} from '../config/adminMenuRegistry';

export type MenuAccess = 'none' | EmployeeMenuPermission;

interface Result {
    /** 메뉴별 접근 권한 */
    getPermission: (key: AdminMenuKey) => MenuAccess;
    /** 사이드바에 표시할 메뉴 목록 (현재 사용자 기준) */
    allowedMenus: AdminMenuDef[];
    /** 직원이 admin 화면 어디든 들어갈 수 있는지 여부 (토글 표시용) */
    hasAnyAccess: boolean;
    /** 직원이 관리자 메뉴 권한을 위임받았는지 (admin/superAdmin 본인 권한과 구분) */
    isDelegated: boolean;
    loading: boolean;
}

export function useEmployeeMenuPermissions(): Result {
    const { userData, isSuperAdmin } = useAuth();
    const role = userData?.role;
    const orgId = userData?.organizationId;

    const isPrivileged = isSuperAdmin || role === 'admin';

    const [permissions, setPermissions] = useState<Partial<Record<AdminMenuKey, EmployeeMenuPermission>>>({});
    const [loading, setLoading] = useState<boolean>(!isPrivileged);

    useEffect(() => {
        if (isPrivileged || !orgId) {
            setLoading(false);
            return;
        }
        setLoading(true);
        const unsub = onSnapshot(
            doc(db, 'organizations', orgId),
            (snap) => {
                const data = snap.data();
                const raw = (data?.employeeMenuPermissions ?? {}) as Partial<Record<AdminMenuKey, EmployeeMenuPermission>>;
                setPermissions(raw);
                setLoading(false);
            },
            () => { setLoading(false); }
        );
        return () => unsub();
    }, [isPrivileged, orgId]);

    return useMemo<Result>(() => {
        const getPermission = (key: AdminMenuKey): MenuAccess => {
            if (isPrivileged) return 'write';
            const def = ADMIN_MENU_REGISTRY.find(m => m.key === key);
            if (!def || def.alwaysAdminOnly) return 'none';
            return permissions[key] ?? 'none';
        };

        const allowedMenus = isPrivileged
            ? ADMIN_MENU_REGISTRY
            : ADMIN_MENU_REGISTRY.filter(m => !m.alwaysAdminOnly && permissions[m.key]);

        const hasAnyAccess = allowedMenus.length > 0;
        const isDelegated = !isPrivileged && hasAnyAccess;

        return { getPermission, allowedMenus, hasAnyAccess, isDelegated, loading };
    }, [isPrivileged, permissions, loading]);
}

export default useEmployeeMenuPermissions;
