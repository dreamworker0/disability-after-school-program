import React, { useId } from 'react';
import { Clock, CheckCircle2, AlertCircle, Trash2, Edit3 } from 'lucide-react';
import type { ActivityRecord } from '../../../../types/activityRecord';
import type { Program } from '../../../../types/program';
import ProgramCombobox from './ProgramCombobox';

interface Props {
  record: ActivityRecord;
  programs: Program[];
  editingSlot: string | null;
  setEditingSlot: (slot: string | null) => void;
  handleAddOrUpdate: (record: ActivityRecord | undefined, plan: undefined, timeSlot: string, field: string, value: string) => void;
  handleSlotDelete: (slot: string, record: ActivityRecord | undefined) => void;
}

export function ActivityExtraSlotCard({
  record,
  programs,
  editingSlot,
  setEditingSlot,
  handleAddOrUpdate,
  handleSlotDelete
}: Props) {
  const fieldId = useId();
  const editKey = `__extra__${record.id}`;
  const isCompleted = record.status === 'completed';
  const displayProgram = record.programCategory;
  const label = record.timeSlot || '추가';

  return (
    <div className="card bg-white dark:bg-surface-900 shadow-sm border border-primary-200 dark:border-primary-800/40 rounded-xl overflow-hidden mb-3">
      <div className="bg-primary-50/50 dark:bg-primary-900/10 border-b border-primary-100 dark:border-primary-800/30 px-3 py-2.5 flex flex-col gap-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="inline-flex items-center gap-1.5 font-bold uppercase tracking-wider text-primary-700 dark:text-primary-400 bg-primary-100 dark:bg-primary-900/30 px-2.5 py-1 rounded-md min-w-0" title={label}>
            <Clock className="w-4 h-4 shrink-0" />
            <span className="truncate">{label}</span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {isCompleted ? (
              <span className="badge bg-emerald-100 text-emerald-700 flex items-center gap-1.5 px-2 py-1 whitespace-nowrap">
                <CheckCircle2 className="w-3.5 h-3.5" /> 변경완료
              </span>
            ) : (
              <span className="badge bg-amber-100 text-amber-700 flex items-center gap-1.5 px-2 py-1 whitespace-nowrap">
                <AlertCircle className="w-3.5 h-3.5" /> 미변경
              </span>
            )}
            <button
              type="button"
              onClick={(e) => { e.preventDefault(); e.stopPropagation(); handleSlotDelete(record.timeSlot || '', record); }}
              className="flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-red-600 bg-red-50 hover:bg-red-100 dark:bg-red-900/20 dark:hover:bg-red-900/40 dark:text-red-400 rounded-md transition-colors border border-red-100 dark:border-red-900/30 whitespace-nowrap"
              title="항목 삭제"
            >
              <Trash2 className="w-3.5 h-3.5" /> 삭제
            </button>
          </div>
        </div>
        <div className="flex items-center gap-1.5 w-full">
          <input
            type="time"
            className="input text-sm py-1 px-2 w-full max-w-[130px] bg-white dark:bg-surface-900 border-surface-200 dark:border-surface-700 focus:ring-primary-500 focus:border-primary-500 shadow-sm"
            value={record.startTime || ''}
            onChange={(e) => handleAddOrUpdate(record, undefined, record.timeSlot || '', 'startTime', e.target.value)}
          />
          <span className="text-surface-400 font-medium shrink-0">~</span>
          <input
            type="time"
            className="input text-sm py-1 px-2 w-full max-w-[130px] bg-white dark:bg-surface-900 border-surface-200 dark:border-surface-700 focus:ring-primary-500 focus:border-primary-500 shadow-sm"
            value={record.endTime || ''}
            onChange={(e) => handleAddOrUpdate(record, undefined, record.timeSlot || '', 'endTime', e.target.value)}
          />
        </div>
      </div>
      <div className="p-3">
        <div role="group" aria-labelledby={`${fieldId}-program`} className="space-y-2">
          <span id={`${fieldId}-program`} className="text-xs font-bold text-surface-500 flex items-center gap-1">진행 프로그램</span>
          {editingSlot === editKey ? (
            <ProgramCombobox
              initialValue={displayProgram || ''}
              programs={programs}
              slot={editKey}
              onSave={(val) => { handleAddOrUpdate(record, undefined, record.timeSlot || '', 'programCategory', val); setEditingSlot(null); }}
              onCancel={() => setEditingSlot(null)}
            />
          ) : (
            <div className="flex items-center justify-between bg-surface-50 dark:bg-surface-800/50 border border-surface-200 dark:border-surface-700 rounded-lg px-3 py-2 transition-colors hover:bg-surface-100 dark:hover:bg-surface-800">
              <span className={`text-sm ${displayProgram ? 'text-surface-900 dark:text-surface-100 font-medium' : 'text-surface-400'}`}>
                {displayProgram || '진행된 프로그램이 없습니다.'}
              </span>
              <button
                onClick={() => setEditingSlot(editKey)}
                className="flex items-center gap-1 text-xs font-medium text-primary-600 hover:text-primary-700 dark:text-primary-400 dark:hover:text-primary-300 px-2 py-1 rounded hover:bg-primary-50 dark:hover:bg-primary-900/20 transition-colors"
              >
                <Edit3 className="w-3.5 h-3.5" /> 수정
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default React.memo(ActivityExtraSlotCard);
