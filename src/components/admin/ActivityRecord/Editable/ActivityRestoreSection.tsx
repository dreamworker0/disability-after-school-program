import React from 'react';
import { Plus } from 'lucide-react';
import type { ActivityRecord } from '../../../../types/activityRecord';

interface Props {
  hiddenSlots: string[];
  dynamicSlots: string[];
  records: ActivityRecord[];
  selectedDate: string;
  selectedClient: string;
  handleSlotRestore: (slot: string, record: ActivityRecord | undefined) => void;
}

export function ActivityRestoreSection({
  hiddenSlots,
  dynamicSlots,
  records,
  selectedDate,
  selectedClient,
  handleSlotRestore
}: Props) {
  const hiddenSlotNames = dynamicSlots.filter(s => hiddenSlots.includes(s));
  if (hiddenSlotNames.length === 0) return null;

  return (
    <div className="flex flex-wrap gap-2 mt-4 pt-4 border-t border-surface-200 dark:border-surface-700 border-dashed">
      <span className="text-sm text-surface-500 dark:text-surface-400 flex items-center mr-1">삭제된 항목 복원:</span>
      {hiddenSlotNames.map(slot => {
        const record = records.find(r => r.date === selectedDate && r.timeSlot === slot && r.beneficiaryId === selectedClient && r.status === 'hidden');
        return (
          <button
            key={`restore-${slot}`}
            onClick={() => handleSlotRestore(slot, record)}
            className="btn btn-outline text-xs px-2.5 py-1.5 flex items-center gap-1 hover:bg-surface-100 dark:hover:bg-surface-800"
            title={`${slot} 복원`}
          >
            <Plus className="w-3.5 h-3.5" /> {slot}
          </button>
        );
      })}
    </div>
  );
}

export default React.memo(ActivityRestoreSection);
