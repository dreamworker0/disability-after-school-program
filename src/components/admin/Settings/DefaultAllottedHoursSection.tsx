/**
 * DefaultAllottedHoursSection — 당사자 월 배정시간 기본값 설정
 *
 * 여기서 정하는 값은 "새 당사자를 등록할 때 폼에 채워지는 초기값"일 뿐이다.
 * 월별 실제 배정시간의 진실은 각 당사자의 이력(`beneficiary.history[].allottedHours`)이 갖고 있으므로,
 * 이 값을 바꿔도 이미 등록된 당사자나 과거 기록지에는 소급되지 않는다(그래야 지난 달 기록지가 안 흔들린다).
 */
import { useState, useEffect } from 'react';
import { DEFAULT_ALLOTTED_HOURS } from '../../../schemas/beneficiary';

interface Props {
    /** 현재 저장된 기본값 */
    value: number;
    saving: boolean;
    onSave: (hours: number) => void;
}

export default function DefaultAllottedHoursSection({ value, saving, onSave }: Props) {
    const [hours, setHours] = useState(String(value));

    // 상위 폼이 기관 문서를 다시 읽어오면 입력값도 맞춘다.
    useEffect(() => { setHours(String(value)); }, [value]);

    const parsed = Number(hours);
    const isValid = Number.isFinite(parsed) && parsed > 0 && parsed <= 999;
    const isDirty = parsed !== value;

    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        if (!isValid) return;
        onSave(parsed);
    };

    return (
        <div className="glass-card p-6 mb-6">
            <h2 className="text-lg font-semibold text-surface-900 dark:text-surface-100 mb-1">월 배정시간 기본값</h2>
            <p className="text-xs text-surface-400 mb-4">
                새 당사자를 등록할 때 배정시간 칸에 미리 채워질 값입니다. 방과후활동서비스 기준은 월 {DEFAULT_ALLOTTED_HOURS}시간입니다.
                당사자별로 다르게 지정할 수 있고, 여기서 값을 바꿔도 <strong>이미 등록된 당사자와 지난 기록지에는 적용되지 않습니다.</strong>
            </p>
            <form onSubmit={handleSubmit} className="space-y-4">
                <div>
                    <label htmlFor="default-allotted-hours" className="label">기본 배정시간</label>
                    <div className="flex items-center gap-2">
                        <input
                            id="default-allotted-hours"
                            type="number"
                            min={1}
                            max={999}
                            step={1}
                            value={hours}
                            onChange={e => setHours(e.target.value)}
                            className="input w-28"
                            required
                        />
                        <span className="text-sm text-surface-600 dark:text-surface-300">시간 / 월</span>
                    </div>
                    {!isValid && hours !== '' && (
                        <p className="text-xs text-red-500 mt-1">1~999 사이의 시간을 입력해주세요.</p>
                    )}
                </div>
                <div className="flex justify-end">
                    <button type="submit" disabled={saving || !isValid || !isDirty} className="btn btn-primary">
                        {saving ? (<><div className="w-4 h-4 spinner" />저장 중...</>) : '변경사항 저장'}
                    </button>
                </div>
            </form>
        </div>
    );
}
