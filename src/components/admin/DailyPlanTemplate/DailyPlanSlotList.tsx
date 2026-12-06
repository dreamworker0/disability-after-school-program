import { Plus, Trash2, ArrowUp, ArrowDown } from 'lucide-react';
import type { DailyPlanTemplateItem } from './types';

interface Props {
  slots: DailyPlanTemplateItem[];
  onMoveUp: (index: number) => void;
  onMoveDown: (index: number) => void;
  onChange: (index: number, field: keyof DailyPlanTemplateItem, value: string) => void;
  onRemove: (id: string) => void;
  onAdd: () => void;
}

/** 일일계획 템플릿의 시간 슬롯 입력 목록(행 + 순서변경/삭제 + 추가 버튼). DailyPlanTemplateModal에서 추출. */
export default function DailyPlanSlotList({ slots, onMoveUp, onMoveDown, onChange, onRemove, onAdd }: Props) {
  return (
    <>
      <div className="space-y-3">
        {slots.length > 0 && (
          <div className="hidden sm:flex items-center gap-3 px-3 pb-1">
            <div className="w-6 shrink-0" />
            <div className="flex-1 grid grid-cols-3 gap-3">
              <div className="text-xs font-semibold text-surface-500 px-1">항목명</div>
              <div className="text-xs font-semibold text-surface-500 px-1">시작 시간</div>
              <div className="text-xs font-semibold text-surface-500 px-1">종료 시간</div>
            </div>
            <div className="w-9 shrink-0" />
          </div>
        )}
        {slots.map((template, index) => (
          <div key={template.id} className="flex items-center gap-3 bg-surface-50 dark:bg-surface-800/50 p-3 rounded-xl border border-surface-200 dark:border-surface-700">
            <div className="flex flex-col gap-1 shrink-0">
              <button type="button" onClick={() => onMoveUp(index)} disabled={index === 0} aria-label={`${index + 1}번째 항목 위로 이동`} className="p-1 text-surface-400 hover:text-surface-600 disabled:opacity-30 disabled:hover:text-surface-400 transition-colors">
                <ArrowUp className="w-4 h-4" />
              </button>
              <button type="button" onClick={() => onMoveDown(index)} disabled={index === slots.length - 1} aria-label={`${index + 1}번째 항목 아래로 이동`} className="p-1 text-surface-400 hover:text-surface-600 disabled:opacity-30 disabled:hover:text-surface-400 transition-colors">
                <ArrowDown className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <input
                  type="text"
                  className="input w-full text-sm py-2 bg-white dark:bg-surface-900"
                  placeholder={template.placeholderText || '항목명 (예: 오전)'}
                  value={template.name}
                  onChange={(e) => onChange(index, 'name', e.target.value)}
                />
              </div>
              <div>
                <input
                  type="time"
                  className="input w-full text-sm py-2 bg-white dark:bg-surface-900 text-surface-900 dark:text-surface-100 [color-scheme:light] dark:[color-scheme:dark] [&::-webkit-calendar-picker-indicator]:cursor-pointer [&::-webkit-calendar-picker-indicator]:opacity-60 hover:[&::-webkit-calendar-picker-indicator]:opacity-100 transition-all"
                  value={template.startTime}
                  onChange={(e) => onChange(index, 'startTime', e.target.value)}
                  title="시작 시간"
                />
              </div>
              <div>
                <input
                  type="time"
                  className="input w-full text-sm py-2 bg-white dark:bg-surface-900 text-surface-900 dark:text-surface-100 [color-scheme:light] dark:[color-scheme:dark] [&::-webkit-calendar-picker-indicator]:cursor-pointer [&::-webkit-calendar-picker-indicator]:opacity-60 hover:[&::-webkit-calendar-picker-indicator]:opacity-100 transition-all"
                  value={template.endTime}
                  onChange={(e) => onChange(index, 'endTime', e.target.value)}
                  title="종료 시간"
                />
              </div>
            </div>

            <button
              type="button"
              onClick={() => onRemove(template.id)}
              aria-label={`${index + 1}번째 항목 삭제`}
              className="p-2 text-red-500 hover:bg-red-50 dark:hover:bg-red-900/30 rounded-lg transition-colors shrink-0 self-center"
            >
              <Trash2 className="w-5 h-5" />
            </button>
          </div>
        ))}

        {slots.length === 0 && (
          <div className="text-center py-8 text-surface-500 dark:text-surface-400">
            등록된 항목이 없습니다. 항목을 추가해주세요.
          </div>
        )}
      </div>

      <button
        type="button"
        onClick={onAdd}
        className="mt-4 w-full py-3 flex items-center justify-center gap-2 border-2 border-dashed border-primary-300 dark:border-primary-800 text-primary-600 dark:text-primary-400 hover:bg-primary-50 dark:hover:bg-primary-900/20 rounded-xl transition-colors font-medium"
      >
        <Plus className="w-5 h-5" />
        항목 추가
      </button>
    </>
  );
}
