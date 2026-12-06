import { useMemo, useState } from 'react';
import { UserCheck, X } from 'lucide-react';
import type { User } from '../../../types/user';
import type { ClassMatching } from '../../../types/classMatching';
import StaffMultiSelect from '../ClassMatching/StaffMultiSelect';

interface StaffHandoverModalProps {
    show: boolean;
    onClose: () => void;
    /** 퇴사 처리된 직원 */
    resignedStaff: { id: string; name: string } | null;
    /** 현재 달에서 해당 직원이 담당이던 반 매칭들 */
    matchings: ClassMatching[];
    /** 칩 이름 해석용 전체 멤버 */
    allStaffs: User[];
    /** 새로 배정 가능한 후보(재직자, 퇴사자 본인 제외) */
    assignableStaffs: User[];
    /** 반별 후임 담당자 선택값을 저장 */
    onSave: (selectionByGroup: Record<string, string[]>) => Promise<void>;
    saving?: boolean;
}

export default function StaffHandoverModal({
    show,
    onClose,
    resignedStaff,
    matchings,
    allStaffs,
    assignableStaffs,
    onSave,
    saving = false,
}: StaffHandoverModalProps) {
    // 담당이던 반 목록(중복 제거) + 각 반의 현재 staffIds
    const affectedGroups = useMemo(() => {
        const map = new Map<string, string[]>();
        for (const m of matchings) {
            const group = m.group || '';
            if (!group) continue;
            if (!map.has(group)) {
                const ids = m.staffIds && m.staffIds.length > 0 ? m.staffIds : (m.staffId ? [m.staffId] : []);
                map.set(group, ids);
            }
        }
        return Array.from(map.entries()).map(([group, staffIds]) => ({ group, staffIds }));
    }, [matchings]);

    // 반별 후임 선택값 — 퇴사자 uid를 뺀 현재 담당자로 초기화
    const [selection, setSelection] = useState<Record<string, string[]>>(() => {
        const init: Record<string, string[]> = {};
        for (const { group, staffIds } of affectedGroups) {
            init[group] = staffIds.filter(id => id !== resignedStaff?.id);
        }
        return init;
    });

    if (!show || !resignedStaff) return null;

    const handleChange = (group: string, ids: string[]) => {
        setSelection(prev => ({ ...prev, [group]: ids }));
    };

    return (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[100] flex items-center justify-center p-4 animate-fade-in" role="dialog" aria-modal="true" aria-label="담당 반 재배정">
            <div className="bg-white dark:bg-gray-800 rounded-2xl shadow-xl w-full max-w-md overflow-hidden animate-slide-up flex flex-col max-h-[85vh]">
                <div className="p-6 pb-4 border-b border-gray-100 dark:border-gray-700 flex items-center justify-between">
                    <h3 className="text-lg font-bold text-gray-900 dark:text-white flex items-center gap-2">
                        <UserCheck className="w-5 h-5 text-primary-500" aria-hidden="true" />
                        담당 반 재배정
                    </h3>
                    <button onClick={onClose} disabled={saving} className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 transition-colors disabled:opacity-50" aria-label="닫기">
                        <X className="w-5 h-5" />
                    </button>
                </div>

                <div className="p-6 overflow-y-auto flex-1 space-y-4">
                    <p className="text-sm text-gray-600 dark:text-gray-300">
                        <span className="font-semibold text-gray-900 dark:text-white">{resignedStaff.name}</span> 직원이 담당하던 반입니다.
                        후임 담당자를 지정해 주세요. 비워두면 담당자 미지정으로 저장됩니다.
                    </p>
                    <p className="text-xs text-gray-400 dark:text-gray-500">
                        이번 달 배정만 변경됩니다. 다른 달은 <span className="font-medium">[반 매칭]</span> 화면에서 확인하세요.
                    </p>

                    <div className="space-y-3">
                        {affectedGroups.map(({ group }) => (
                            <div key={group} className="rounded-xl border border-surface-100 dark:border-surface-700 bg-surface-50 dark:bg-surface-800/40 p-3 space-y-2">
                                <div className="flex items-center gap-2">
                                    <div className="w-6 h-6 rounded-md bg-primary-500 flex items-center justify-center text-white text-xs font-bold shrink-0">
                                        {group.charAt(0)}
                                    </div>
                                    <span className="font-medium text-sm text-surface-800 dark:text-surface-100">{group}</span>
                                </div>
                                <StaffMultiSelect
                                    value={selection[group] ?? []}
                                    staffs={allStaffs}
                                    assignableStaffs={assignableStaffs}
                                    onChange={(ids) => handleChange(group, ids)}
                                />
                            </div>
                        ))}
                    </div>
                </div>

                <div className="p-4 border-t border-gray-100 dark:border-gray-700 flex gap-2">
                    <button onClick={onClose} className="btn-secondary flex-1 py-2 text-sm" disabled={saving} aria-label="나중에 재배정하기">
                        나중에 하기
                    </button>
                    <button onClick={() => onSave(selection)} className="btn-primary flex-1 py-2 text-sm" disabled={saving} aria-label="재배정 저장">
                        {saving ? '저장 중…' : '재배정 저장'}
                    </button>
                </div>
            </div>
        </div>
    );
}
