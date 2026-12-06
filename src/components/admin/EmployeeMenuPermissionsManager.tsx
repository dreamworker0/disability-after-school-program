/**
 * EmployeeMenuPermissionsManager — 관리자가 소속 직원에게 노출/위임할
 * 관리자 메뉴를 메뉴별로 (안 보임 / 읽기 / 쓰기) 3단계로 설정.
 */
import { useEffect, useState } from 'react';
import { useAuth } from '../../hooks/useAuth';
import { useToast } from '../../hooks/useToast';
import { getOrganization, updateOrganization } from '../../lib/firestore';
import { logger } from '../../lib/logger';
import { ADMIN_MENU_REGISTRY, type AdminMenuKey, type EmployeeMenuPermission } from '../../config/adminMenuRegistry';

type PermissionMap = Partial<Record<AdminMenuKey, EmployeeMenuPermission>>;
type Choice = 'none' | EmployeeMenuPermission;

function getChoice(map: PermissionMap, key: AdminMenuKey): Choice {
    return map[key] ?? 'none';
}

export default function EmployeeMenuPermissionsManager() {
    const { userData } = useAuth();
    const orgId = userData?.organizationId;
    const { showToast } = useToast();

    const [permissions, setPermissions] = useState<PermissionMap>({});
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);

    useEffect(() => {
        if (!orgId) return;
        let cancelled = false;
        (async () => {
            try {
                const org = await getOrganization(orgId);
                if (!cancelled && org) {
                    setPermissions(((org as { employeeMenuPermissions?: PermissionMap }).employeeMenuPermissions) ?? {});
                }
            } catch (err) {
                logger.error('직원 메뉴 권한 로드 실패:', err);
            } finally {
                if (!cancelled) setLoading(false);
            }
        })();
        return () => { cancelled = true; };
    }, [orgId]);

    const handleChange = async (key: AdminMenuKey, value: Choice) => {
        if (!orgId) return;
        const next: PermissionMap = { ...permissions };
        if (value === 'none') {
            delete next[key];
        } else {
            next[key] = value;
        }
        setPermissions(next);
        setSaving(true);
        try {
            await updateOrganization(orgId, { employeeMenuPermissions: next });
            showToast('저장되었습니다.', 'success');
        } catch (err) {
            logger.error('직원 메뉴 권한 저장 실패:', err);
            showToast('저장에 실패했습니다.', 'error');
            // 롤백
            setPermissions(permissions);
        } finally {
            setSaving(false);
        }
    };

    if (loading) {
        return (
            <div className="glass-card p-6 mb-6">
                <div className="flex items-center justify-center py-8">
                    <div className="w-6 h-6 spinner" />
                </div>
            </div>
        );
    }

    return (
        <div className="glass-card p-6 mb-6">
            <div className="flex items-start justify-between mb-1 gap-3">
                <h2 className="text-lg font-semibold text-surface-900 dark:text-surface-100">직원 메뉴 권한</h2>
                {saving && <span className="text-xs text-surface-400">저장 중…</span>}
            </div>
            <p className="text-xs text-surface-500 dark:text-surface-400 mb-4">
                소속 직원이 관리자 화면으로 전환했을 때 어떤 메뉴를 볼 수 있는지, 데이터 수정도 가능한지를 메뉴별로 설정합니다.
                '결제·설정·직원 관리'는 관리자 전용으로 위임할 수 없습니다.
            </p>
            <div className="divide-y divide-surface-100 dark:divide-surface-700 border border-surface-100 dark:border-surface-700 rounded-xl overflow-hidden">
                {ADMIN_MENU_REGISTRY.map((m) => {
                    const disabled = !!m.alwaysAdminOnly;
                    const value: Choice = disabled ? 'none' : getChoice(permissions, m.key);
                    return (
                        <div key={m.key} className={`flex items-center justify-between gap-3 px-3 py-2.5 ${disabled ? 'bg-surface-50/60 dark:bg-surface-800/40' : ''}`}>
                            <div className="flex items-center gap-2 min-w-0">
                                <span className="text-surface-500 dark:text-surface-400 flex-shrink-0">{m.icon}</span>
                                <span className="text-sm text-surface-800 dark:text-surface-200 truncate">{m.label}</span>
                                {disabled && (
                                    <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300 flex-shrink-0">관리자 전용</span>
                                )}
                            </div>
                            <div className="flex items-center gap-1 flex-shrink-0">
                                {(['none', 'read', 'write'] as Choice[]).map((opt) => {
                                    const selected = value === opt;
                                    const label = opt === 'none' ? '안 보임' : opt === 'read' ? '읽기' : '쓰기';
                                    return (
                                        <button
                                            key={opt}
                                            type="button"
                                            disabled={disabled || saving}
                                            onClick={() => !disabled && !selected && handleChange(m.key, opt)}
                                            className={`text-xs px-2.5 py-1 rounded-lg border transition-colors ${selected
                                                ? 'bg-primary-100 text-primary-700 border-primary-200 dark:bg-primary-900/40 dark:text-primary-300 dark:border-primary-800 font-semibold'
                                                : 'bg-white dark:bg-surface-800 text-surface-500 dark:text-surface-400 border-surface-200 dark:border-surface-700 hover:bg-surface-50 dark:hover:bg-surface-700'
                                                } ${disabled ? 'opacity-50 cursor-not-allowed' : ''}`}
                                        >
                                            {label}
                                        </button>
                                    );
                                })}
                            </div>
                        </div>
                    );
                })}
            </div>
        </div>
    );
}
