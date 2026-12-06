import { Copy } from 'lucide-react';
import { WEEKDAY_LABELS, type Weekday } from '../../../types/dailyPlanTemplate';
import type { SlotsByWeekdayItems } from './types';

interface Props {
  copyableDays: Weekday[];
  weekdaySlots: SlotsByWeekdayItems;
  onCopy: (w: Weekday) => void;
  /** 트리거 버튼 클래스 (호출처마다 스타일 상이) */
  triggerClassName: string;
  triggerLabel: string;
  /** Copy 아이콘 클래스 (크기 상이) */
  iconClassName: string;
  /** 드롭다운 메뉴 위치 클래스 (예: 'top-full right-0 mt-1') */
  menuClassName: string;
  triggerTitle?: string;
}

/** "다른 요일에서 일정 가져오기" 드롭다운. DailyPlanTemplateModal의 두 중복 구현을 통합. */
export default function CopyFromDayDropdown({
  copyableDays,
  weekdaySlots,
  onCopy,
  triggerClassName,
  triggerLabel,
  iconClassName,
  menuClassName,
  triggerTitle,
}: Props) {
  return (
    <div className="relative group/copyday">
      <button type="button" className={triggerClassName} title={triggerTitle}>
        <Copy className={iconClassName} />
        {triggerLabel}
      </button>
      <div className={`absolute bg-white dark:bg-surface-800 border border-surface-200 dark:border-surface-700 rounded-xl shadow-lg py-1.5 min-w-[200px] z-20 opacity-0 invisible group-hover/copyday:opacity-100 group-hover/copyday:visible transition-all duration-150 ${menuClassName}`}>
        {copyableDays.map(w => (
          <button
            key={w}
            type="button"
            onClick={() => onCopy(w)}
            className="w-full text-left px-4 py-2 text-sm text-surface-700 dark:text-surface-200 hover:bg-primary-50 dark:hover:bg-primary-900/30 hover:text-primary-700 dark:hover:text-primary-300 transition-colors flex items-center gap-2 whitespace-nowrap"
          >
            <span className="w-5 h-5 rounded-full bg-amber-100 dark:bg-amber-900/40 text-amber-600 dark:text-amber-400 flex items-center justify-center text-xs font-bold shrink-0">{WEEKDAY_LABELS[w]}</span>
            {weekdaySlots[w]!.length}개 항목
          </button>
        ))}
      </div>
    </div>
  );
}
