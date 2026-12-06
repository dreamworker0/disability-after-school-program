import { useId, useState } from 'react';
import type {
    PaymentThresholdSetting,
    PaymentThresholdSettingFormData,
    PaymentThresholdTier,
} from '../../../types/paymentThresholdSetting';
import { DEFAULT_PAYMENT_THRESHOLD_TIERS } from '../../../types/paymentThresholdSetting';
import { formatYearMonth, getCurrentYearMonth, isCurrentlyActive } from './scheduleSettingsUtils';

function getEmptyForm(): PaymentThresholdSettingFormData {
    return {
        effectiveFrom: getCurrentYearMonth(),
        tiers: DEFAULT_PAYMENT_THRESHOLD_TIERS.map(t => ({ ...t })),
    };
}

function PaymentThresholdForm({
    initial,
    onSubmit,
    onCancel,
    saving,
    submitLabel,
}: {
    initial: PaymentThresholdSettingFormData;
    onSubmit: (data: PaymentThresholdSettingFormData) => Promise<boolean>;
    onCancel: () => void;
    saving: boolean;
    submitLabel: string;
}) {
    const fieldId = useId();
    const [effectiveFrom, setEffectiveFrom] = useState(initial.effectiveFrom);
    const [tiers, setTiers] = useState<PaymentThresholdTier[]>(
        initial.tiers.length > 0 ? initial.tiers : [{ label: '', ratio: 0 }]
    );

    const updateTier = (idx: number, patch: Partial<PaymentThresholdTier>) => {
        setTiers(prev => prev.map((t, i) => (i === idx ? { ...t, ...patch } : t)));
    };
    const addTier = () => setTiers(prev => [...prev, { label: '', ratio: 0 }]);
    const removeTier = (idx: number) => setTiers(prev => prev.filter((_, i) => i !== idx));

    const validTiers = tiers.filter(t => t.ratio > 0);
    const canSubmit = !!effectiveFrom && validTiers.length > 0 && !saving;

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!canSubmit) return;
        const ok = await onSubmit({ effectiveFrom, tiers });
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
                <p className="text-xs text-surface-400 mt-1">선택한 달부터 이 인정결제 기준이 적용됩니다.</p>
            </div>

            <div>
                <span id={`${fieldId}-tiers`} className="label">기준 단계</span>
                <p className="text-xs text-surface-400 mb-2">
                    총 수급시간(기준시간) 대비 결제 비율입니다. 단계가 여러 개면 모두 추가하세요. (예: 1차 80%, 2차 90%)
                </p>
                <div className="space-y-2" role="group" aria-labelledby={`${fieldId}-tiers`}>
                    {tiers.map((tier, idx) => (
                        <div key={idx} className="flex items-center gap-2">
                            <input
                                type="text"
                                value={tier.label}
                                onChange={e => updateTier(idx, { label: e.target.value })}
                                className="input flex-1"
                                placeholder={`단계 이름 (예: ${idx === 0 ? '인정결제 기준' : `${idx + 1}차 인정`})`}
                                aria-label={`${idx + 1}번째 단계 이름`}
                            />
                            <div className="flex items-center gap-1 shrink-0">
                                <input
                                    type="number"
                                    min={1}
                                    max={100}
                                    value={tier.ratio || ''}
                                    onChange={e => updateTier(idx, { ratio: Number(e.target.value) })}
                                    className="input w-20"
                                    placeholder="80"
                                    aria-label={`${idx + 1}번째 단계 비율(%)`}
                                />
                                <span className="text-sm text-surface-600 dark:text-surface-300">%</span>
                            </div>
                            <button
                                type="button"
                                onClick={() => removeTier(idx)}
                                disabled={tiers.length <= 1}
                                className="p-1.5 rounded-lg text-surface-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-900/30 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                                title="단계 삭제"
                                aria-label={`${idx + 1}번째 단계 삭제`}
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
                    onClick={addTier}
                    className="mt-2 text-xs text-primary-600 dark:text-primary-400 hover:text-primary-700 flex items-center gap-1"
                >
                    <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M12 4.5v15m7.5-7.5h-15" />
                    </svg>
                    단계 추가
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

function PaymentThresholdSettingRow({
    setting,
    allSettings,
    idx,
    onEdit,
    onDelete,
}: {
    setting: PaymentThresholdSetting;
    allSettings: PaymentThresholdSetting[];
    idx: number;
    onEdit: () => void;
    onDelete: () => void;
}) {
    const active = isCurrentlyActive(setting, allSettings);
    const nextSetting = allSettings[idx - 1];
    const endLabel = nextSetting
        ? `${formatYearMonth(nextSetting.effectiveFrom)} 이전`
        : '현재';
    const sortedTiers = [...setting.tiers].sort((a, b) => a.ratio - b.ratio);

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
                    {sortedTiers.length === 0 ? (
                        <span className="text-xs text-surface-400">단계 없음</span>
                    ) : sortedTiers.map((tier, i) => (
                        <span
                            key={i}
                            className="inline-flex items-center gap-1 text-xs font-medium px-2 py-0.5 rounded-full bg-blue-100 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300"
                        >
                            {tier.label ? `${tier.label} · ` : ''}{tier.ratio}%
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
                    aria-label="기준 수정"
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
                    aria-label="기준 삭제"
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
    settings: PaymentThresholdSetting[];
    saving: boolean;
    onAdd: (data: PaymentThresholdSettingFormData) => Promise<boolean>;
    onUpdate: (id: string, data: PaymentThresholdSettingFormData) => Promise<boolean>;
    onDelete: (id: string) => void;
}

/** 인정결제 기준(결제율 임계) 이력 섹션 */
export default function PaymentThresholdSection({ settings, saving, onAdd, onUpdate, onDelete }: Props) {
    const [showForm, setShowForm] = useState(false);
    const [editingId, setEditingId] = useState<string | null>(null);

    return (
        <div>
            <div className="flex items-center justify-between mb-1">
                <p className="text-sm font-semibold text-surface-700 dark:text-surface-300">
                    인정결제 기준 이력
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
                인정결제(20%)를 하려면 총 수급시간의 일정 비율(예: 80%)이 먼저 결제되어 있어야 합니다.
                이 기준 비율을 월 단위 이력으로 관리합니다. 단계가 여러 개일 수 있습니다.
            </p>

            {showForm && (
                <div className="mb-3">
                    <PaymentThresholdForm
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
                    <p className="font-medium text-surface-500 dark:text-surface-400">인정결제 기준 이력이 없습니다.</p>
                    <p className="text-xs mt-1">기준을 추가하지 않으면 분석 통계에서 기본 80%로 결제율 달성 여부가 표시됩니다.</p>
                </div>
            ) : (
                <div className="space-y-2">
                    {settings.map((setting, idx) => (
                        <div key={setting.id}>
                            {editingId === setting.id ? (
                                <PaymentThresholdForm
                                    initial={{ effectiveFrom: setting.effectiveFrom, tiers: setting.tiers }}
                                    onSubmit={async (data) => onUpdate(setting.id, data)}
                                    onCancel={() => setEditingId(null)}
                                    saving={saving}
                                    submitLabel="수정 저장"
                                />
                            ) : (
                                <PaymentThresholdSettingRow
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
