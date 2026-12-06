import { useId, useState } from 'react';
import type {
    CityGroupTypeSetting,
    CityGroupTypeSettingFormData,
    CityGroupType,
} from '../../../types/cityGroupTypeSetting';
import { formatYearMonth, getCurrentYearMonth, isCurrentlyActive } from './scheduleSettingsUtils';

function getEmptyForm(): CityGroupTypeSettingFormData {
    return {
        effectiveFrom: getCurrentYearMonth(),
        groupTypes: [{ label: '', unitPrice: 0 }],
    };
}

function CityGroupTypeForm({
    initial,
    onSubmit,
    onCancel,
    saving,
    submitLabel,
}: {
    initial: CityGroupTypeSettingFormData;
    onSubmit: (data: CityGroupTypeSettingFormData) => Promise<boolean>;
    onCancel: () => void;
    saving: boolean;
    submitLabel: string;
}) {
    const fieldId = useId();
    const [effectiveFrom, setEffectiveFrom] = useState(initial.effectiveFrom);
    const [groupTypes, setGroupTypes] = useState<CityGroupType[]>(
        initial.groupTypes.length > 0 ? initial.groupTypes : [{ label: '', unitPrice: 0 }]
    );

    const updateGroupType = (idx: number, patch: Partial<CityGroupType>) => {
        setGroupTypes(prev => prev.map((g, i) => (i === idx ? { ...g, ...patch } : g)));
    };
    const addGroupType = () => setGroupTypes(prev => [...prev, { label: '', unitPrice: 0 }]);
    const removeGroupType = (idx: number) => setGroupTypes(prev => prev.filter((_, i) => i !== idx));

    // label 있고 단가>0 인 행만 유효
    const validGroupTypes = groupTypes.filter(g => g.label.trim() && g.unitPrice > 0);
    const canSubmit = !!effectiveFrom && validGroupTypes.length > 0 && !saving;

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!canSubmit) return;
        // 유효 행만 저장 (빈 이름/0원 행 제외)
        const ok = await onSubmit({ effectiveFrom, groupTypes: validGroupTypes });
        if (ok) onCancel();
    };

    return (
        <form onSubmit={handleSubmit} className="space-y-4 p-4 bg-surface-50 dark:bg-surface-800/60 rounded-xl border border-surface-200 dark:border-surface-700">
            <div>
                <label htmlFor={`${fieldId}-effective-from`} className="label">적용 시작 월</label>
                <input
                    id={`${fieldId}-effective-from`}
                    type="month"
                    value={effectiveFrom}
                    onChange={e => setEffectiveFrom(e.target.value)}
                    className="input"
                    required
                />
                <p className="text-xs text-surface-400 mt-1">선택한 달부터 이 그룹형태 단가가 적용됩니다.</p>
            </div>

            <div>
                <span id={`${fieldId}-group-types`} className="label">그룹형태 · 시간당 단가</span>
                <p className="text-xs text-surface-400 mb-2">
                    그룹형태별 시간당 단가(원/시간)입니다. (예: 2인 17,270 / 3인 13,820 / 집중서비스-1인 25,910)
                </p>
                <div className="space-y-2" role="group" aria-labelledby={`${fieldId}-group-types`}>
                    {groupTypes.map((gt, idx) => (
                        <div key={idx} className="flex items-center gap-2">
                            <input
                                type="text"
                                value={gt.label}
                                onChange={e => updateGroupType(idx, { label: e.target.value })}
                                className="input flex-1"
                                placeholder={`그룹형태 이름 (예: ${idx === 0 ? '2인' : idx === 1 ? '3인' : '집중서비스-1인'})`}
                                aria-label={`${idx + 1}번째 그룹형태 이름`}
                            />
                            <div className="flex items-center gap-1 shrink-0">
                                <input
                                    type="number"
                                    min={1}
                                    step={1}
                                    value={gt.unitPrice || ''}
                                    onChange={e => updateGroupType(idx, { unitPrice: Number(e.target.value) })}
                                    className="input w-28"
                                    placeholder="17270"
                                    aria-label={`${idx + 1}번째 그룹형태 시간당 단가(원)`}
                                />
                                <span className="text-sm text-surface-600 dark:text-surface-300 whitespace-nowrap">원/시간</span>
                            </div>
                            <button
                                type="button"
                                onClick={() => removeGroupType(idx)}
                                disabled={groupTypes.length <= 1}
                                className="p-1.5 rounded-lg text-surface-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-900/30 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                                title="그룹형태 삭제"
                                aria-label={`${idx + 1}번째 그룹형태 삭제`}
                            >
                                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M5 12h14" />
                                </svg>
                            </button>
                        </div>
                    ))}
                </div>
                <button
                    type="button"
                    onClick={addGroupType}
                    className="mt-2 text-xs text-primary-600 dark:text-primary-400 hover:text-primary-700 flex items-center gap-1"
                >
                    <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M12 4.5v15m7.5-7.5h-15" />
                    </svg>
                    그룹형태 추가
                </button>
            </div>

            <div className="flex justify-end gap-2">
                <button type="button" onClick={onCancel} className="btn btn-ghost btn-sm">취소</button>
                <button type="submit" disabled={!canSubmit} className="btn btn-primary btn-sm">
                    {saving ? <><div className="w-4 h-4 spinner" />저장 중...</> : submitLabel}
                </button>
            </div>
        </form>
    );
}

function CityGroupTypeSettingRow({
    setting,
    allSettings,
    idx,
    onEdit,
    onDelete,
}: {
    setting: CityGroupTypeSetting;
    allSettings: CityGroupTypeSetting[];
    idx: number;
    onEdit: () => void;
    onDelete: () => void;
}) {
    const active = isCurrentlyActive(setting, allSettings);
    const nextSetting = allSettings[idx - 1];
    const endLabel = nextSetting
        ? `${formatYearMonth(nextSetting.effectiveFrom)} 이전`
        : '현재';

    return (
        <div className={`flex items-center justify-between gap-3 p-3 rounded-xl border transition-colors ${
            active
                ? 'bg-primary-50 dark:bg-primary-900/20 border-primary-200 dark:border-primary-700'
                : 'bg-surface-50 dark:bg-surface-800/50 border-surface-200 dark:border-surface-700'
        }`}>
            <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 mb-1.5">
                    <span className="text-sm font-semibold text-surface-900 dark:text-surface-100">
                        {formatYearMonth(setting.effectiveFrom)}
                    </span>
                    <span className="text-xs text-surface-400">~</span>
                    <span className="text-xs text-surface-500 dark:text-surface-400">{endLabel}</span>
                    {active && (
                        <span className="text-xs font-medium text-primary-600 dark:text-primary-400 bg-primary-100 dark:bg-primary-900/40 px-2 py-0.5 rounded-full">
                            현재 적용 중
                        </span>
                    )}
                </div>
                <div className="flex flex-wrap gap-1.5">
                    {setting.groupTypes.length === 0 ? (
                        <span className="text-xs text-surface-400">그룹형태 없음</span>
                    ) : setting.groupTypes.map((gt, i) => (
                        <span
                            key={i}
                            className="inline-flex items-center gap-1 text-xs font-medium px-2 py-0.5 rounded-full bg-blue-100 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300"
                        >
                            {gt.label} · {gt.unitPrice.toLocaleString()}원
                        </span>
                    ))}
                </div>
            </div>
            <div className="flex items-center gap-1.5 flex-shrink-0">
                <button
                    type="button"
                    onClick={onEdit}
                    className="p-1.5 rounded-lg text-surface-400 hover:text-primary-600 hover:bg-primary-50 dark:hover:bg-primary-900/30 transition-colors"
                    title="수정"
                    aria-label="그룹형태 설정 수정"
                >
                    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" d="m16.862 4.487 1.687-1.688a1.875 1.875 0 1 1 2.652 2.652L10.582 16.07a4.5 4.5 0 0 1-1.897 1.13L6 18l.8-2.685a4.5 4.5 0 0 1 1.13-1.897l8.932-8.931Zm0 0L19.5 7.125" />
                    </svg>
                </button>
                <button
                    type="button"
                    onClick={onDelete}
                    className="p-1.5 rounded-lg text-surface-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-900/30 transition-colors"
                    title="삭제"
                    aria-label="그룹형태 설정 삭제"
                >
                    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" d="m14.74 9-.346 9m-4.788 0L9.26 9m9.968-3.21c.342.052.682.107 1.022.166m-1.022-.165L18.16 19.673a2.25 2.25 0 0 1-2.244 2.077H8.084a2.25 2.25 0 0 1-2.244-2.077L4.772 5.79m14.456 0a48.108 48.108 0 0 0-3.478-.397m-12 .562c.34-.059.68-.114 1.022-.165m0 0a48.11 48.11 0 0 1 3.478-.397m7.5 0v-.916c0-1.18-.91-2.164-2.09-2.201a51.964 51.964 0 0 0-3.32 0c-1.18.037-2.09 1.022-2.09 2.201v.916m7.5 0a48.667 48.667 0 0 0-7.5 0" />
                    </svg>
                </button>
            </div>
        </div>
    );
}

interface Props {
    settings: CityGroupTypeSetting[];
    saving: boolean;
    onAdd: (data: CityGroupTypeSettingFormData) => Promise<boolean>;
    onUpdate: (id: string, data: CityGroupTypeSettingFormData) => Promise<boolean>;
    onDelete: (id: string) => void;
}

/** 시비 그룹형태(단가) 이력 섹션 */
export default function CityGroupTypeSection({ settings, saving, onAdd, onUpdate, onDelete }: Props) {
    const [showForm, setShowForm] = useState(false);
    const [editingId, setEditingId] = useState<string | null>(null);

    return (
        <div className="mb-6">
            <div className="flex items-center justify-between mb-1">
                <p className="text-sm font-semibold text-surface-700 dark:text-surface-300">
                    시비 그룹형태 · 단가 이력
                </p>
                {!showForm && (
                    <button
                        type="button"
                        onClick={() => setShowForm(true)}
                        className="btn btn-outline btn-sm flex items-center gap-1.5"
                    >
                        <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" d="M12 4.5v15m7.5-7.5h-15" />
                        </svg>
                        추가
                    </button>
                )}
            </div>
            <p className="text-xs text-surface-400 mb-3">
                시비는 그룹형태(예: 2인/3인/집중서비스-1인)에 따라 시간당 단가가 다릅니다. 이용자 관리에서 시비 신청 시 그룹형태를 선택합니다.
                단가가 매년 오르면 새 적용 월로 이력을 추가하세요. (그룹형태 이름은 이용자 이력과 이름으로 연결되므로 변경 시 주의)
            </p>

            {showForm && (
                <div className="mb-3">
                    <CityGroupTypeForm
                        initial={getEmptyForm()}
                        onSubmit={onAdd}
                        onCancel={() => setShowForm(false)}
                        saving={saving}
                        submitLabel="추가"
                    />
                </div>
            )}

            {settings.length === 0 ? (
                <div className="text-center py-6 text-surface-400 text-sm rounded-xl bg-surface-50 dark:bg-surface-800/40 border border-dashed border-surface-200 dark:border-surface-700">
                    <p className="font-medium text-surface-500 dark:text-surface-400">시비 그룹형태 이력이 없습니다.</p>
                    <p className="text-xs mt-1">그룹형태를 등록하지 않으면 이용자 관리에서 시비 그룹형태를 선택할 수 없습니다.</p>
                </div>
            ) : (
                <div className="space-y-2">
                    {settings.map((setting, idx) => (
                        <div key={setting.id}>
                            {editingId === setting.id ? (
                                <CityGroupTypeForm
                                    initial={{ effectiveFrom: setting.effectiveFrom, groupTypes: setting.groupTypes }}
                                    onSubmit={async (data) => onUpdate(setting.id, data)}
                                    onCancel={() => setEditingId(null)}
                                    saving={saving}
                                    submitLabel="수정 저장"
                                />
                            ) : (
                                <CityGroupTypeSettingRow
                                    setting={setting}
                                    allSettings={settings}
                                    idx={idx}
                                    onEdit={() => setEditingId(setting.id)}
                                    onDelete={() => onDelete(setting.id)}
                                />
                            )}
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
}
