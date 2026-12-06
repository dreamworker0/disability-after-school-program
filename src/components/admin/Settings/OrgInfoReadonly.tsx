/**
 * OrgInfoReadonly — 기관 식별 정보 (읽기 전용)
 * 기관 ID, 상태, 등록일을 표시
 */
import type { Organization } from '../../../types/organization';

interface OrgInfoReadonlyProps {
    orgId: string | null | undefined;
    org: Organization | null;
}

export default function OrgInfoReadonly({ orgId, org }: OrgInfoReadonlyProps) {
    return (
        <div className="glass-card p-6 mb-6">
            <h2 className="text-lg font-semibold text-surface-900 dark:text-surface-100 mb-4">기관 식별 정보</h2>
            <div className="space-y-3 text-sm">
                <div className="flex justify-between items-center p-3 bg-surface-50 dark:bg-surface-800 rounded-xl">
                    <span className="text-surface-500 dark:text-surface-400">기관 ID</span>
                    <span className="font-mono text-surface-600 dark:text-surface-300 text-xs">{orgId}</span>
                </div>
                <div className="flex justify-between items-center p-3 bg-surface-50 dark:bg-surface-800 rounded-xl">
                    <span className="text-surface-500 dark:text-surface-400">상태</span>
                    <span className="badge-success">{org?.status === 'approved' ? '승인됨' : org?.status}</span>
                </div>
                <div className="flex justify-between items-center p-3 bg-surface-50 dark:bg-surface-800 rounded-xl">
                    <span className="text-surface-500 dark:text-surface-400">등록일</span>
                    <span className="text-surface-600 dark:text-surface-300">
                        {(() => {
                            const ca = org?.createdAt;
                            if (ca && typeof ca === 'object' && 'toDate' in ca && typeof (ca as { toDate?: unknown }).toDate === 'function') {
                                return (ca as { toDate: () => Date }).toDate().toLocaleDateString('ko-KR');
                            }
                            return '-';
                        })()}
                    </span>
                </div>
            </div>
        </div>
    );
}
