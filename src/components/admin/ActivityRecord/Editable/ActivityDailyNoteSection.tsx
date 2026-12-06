import React, { useMemo } from 'react';
import { Edit2 } from 'lucide-react';
import type { ActivityRecord } from '../../../../types/activityRecord';
import type { ActivityPlan } from '../../../../types/activityPlan';
import { isAutoUnusedNote } from '../../../../lib/timeIntervalMerge';

interface Props {
  records: ActivityRecord[];
  plans: ActivityPlan[];
  selectedDate: string;
  selectedClient: string;
  handleAddOrUpdate: (record: ActivityRecord | undefined, plan: ActivityPlan | undefined, timeSlot: string, field: string, value: string) => void;
}

export function ActivityDailyNoteSection({
  records,
  plans,
  selectedDate,
  selectedClient,
  handleAddOrUpdate
}: Props) {
  const { dailyNoteRecord, dailyNotePlan, initialNote, isExplicitlyCleared, isDefaultNote } = useMemo(() => {
    const dRecord = records.find(r => r.date === selectedDate && r.timeSlot === '기타' && r.beneficiaryId === selectedClient);
    const dPlan = plans.find(p => p.date === selectedDate && p.timeSlot === '기타' && p.clientId === selectedClient);

    const savedNote = dRecord?.activityNote ?? dPlan?.note ?? '';
    const explicitlyCleared = dRecord !== undefined && dRecord.activityNote === '';

    // '시간별 미이용' 문구는 더 이상 자동 생성하지 않는다 — 수기 입력만 받는다.
    // (늦은 등원·이른 하원으로 시간만 수정한 날까지 미이용이 자동 기재돼 기록지에 출력되던 문제.
    //  과거 버전이 저장해 버린 자동 문구·예시 문구도 비워서 보여준다)
    const defaultNote = savedNote.trim().endsWith("예) 병원방문") || isAutoUnusedNote(savedNote);

    const initNote = explicitlyCleared || defaultNote ? '' : savedNote;

    return {
      dailyNoteRecord: dRecord,
      dailyNotePlan: dPlan,
      initialNote: initNote,
      isExplicitlyCleared: explicitlyCleared,
      isDefaultNote: defaultNote,
    };
  }, [records, plans, selectedDate, selectedClient]);

  const placeholderText = "종합 특이사항 또는 결석 사유를 입력하세요.";

  return (
    <div className="card bg-amber-50 dark:bg-amber-900/10 shadow-sm border border-amber-200 dark:border-amber-800/30 rounded-xl overflow-hidden mt-6 mb-3">
      <div className="bg-amber-100/50 dark:bg-amber-900/20 border-b border-amber-200 dark:border-amber-800/30 px-3 py-2.5">
        <h3 className="font-bold text-amber-800 dark:text-amber-300 flex items-center gap-2">
          <Edit2 className="w-4 h-4" /> 일일 종합 특이사항 (결석/조퇴 사유 등)
        </h3>
        <p className="text-xs text-amber-600 dark:text-amber-400/80 mt-1">
          이날 하루의 전반적인 특이사항이나 결석 사유가 있다면 여기에 종합해서 적어주세요. (예: "(결) 14:00~18:00 컨디션 저하")
        </p>
      </div>
      <div className="p-3">
        <textarea
          key={`note-${selectedDate}_${selectedClient}-${isExplicitlyCleared ? 'cleared' : isDefaultNote ? 'default' : 'custom'}`}
          className="input w-full resize-y min-h-[100px] text-sm leading-relaxed bg-white dark:bg-surface-900 border-amber-200 dark:border-amber-800/50 focus:border-amber-500 focus:ring-amber-500"
          placeholder={placeholderText}
          defaultValue={initialNote}
          onBlur={(e) => {
            const currentValue = e.target.value;
            if (currentValue !== dailyNoteRecord?.activityNote) {
              if (dailyNoteRecord === undefined && currentValue === '' && initialNote === '') {
                return;
              }
              handleAddOrUpdate(dailyNoteRecord, dailyNotePlan, '기타', 'activityNote', currentValue);
            }
          }}
        />
      </div>
    </div>
  );
}

export default React.memo(ActivityDailyNoteSection);
