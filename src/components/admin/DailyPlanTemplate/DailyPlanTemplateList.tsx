import { Clock, Users } from 'lucide-react';
import { WEEKDAY_ORDER, hasWeekdayOverrides, type DailyPlanTemplate } from '../../../types/dailyPlanTemplate';

interface Props {
  templates: DailyPlanTemplate[];
  /** templateId → 연결된 이용자 이름 목록 */
  usageMap: Record<string, string[]>;
  selectedId: string | null;
  onSelect: (id: string) => void;
}

/** 계획틀의 전체 항목 수 (공통 슬롯 + 요일별 override 슬롯) */
function countSlots(tmpl: DailyPlanTemplate): number {
  const overrideCount = WEEKDAY_ORDER.reduce<number>(
    (sum, w) => sum + (tmpl.slotsByWeekday?.[w]?.length ?? 0),
    0,
  );
  return tmpl.slots.length + overrideCount;
}

/** 하루 계획틀 목록(좌측 사이드바) — 계획틀을 선택하면 우측 상세가 바뀐다. */
export default function DailyPlanTemplateList({ templates, usageMap, selectedId, onSelect }: Props) {
  return (
    <div className="glass-card p-3 lg:sticky lg:top-4 self-start w-full">
      <div className="flex items-center justify-between px-2 pb-2 mb-1 border-b border-surface-200/70 dark:border-surface-700/70">
        <h2 className="text-sm font-bold text-surface-800 dark:text-surface-100">계획틀 목록</h2>
        <span className="text-xs font-medium text-surface-400 dark:text-surface-500">{templates.length}개</span>
      </div>
      <ul className="flex flex-col gap-1 max-h-[70vh] overflow-y-auto" aria-label="계획틀 목록">
        {templates.map(tmpl => {
          const selected = tmpl.id === selectedId;
          const userCount = (usageMap[tmpl.id] ?? []).length;
          return (
            <li key={tmpl.id}>
              <button
                type="button"
                onClick={() => onSelect(tmpl.id)}
                aria-current={selected ? 'true' : undefined}
                aria-label={`${tmpl.label} 계획틀 선택`}
                className={`w-full text-left px-3 py-2.5 rounded-xl border transition-all ${
                  selected
                    ? 'bg-primary-50 dark:bg-primary-900/25 border-primary-300 dark:border-primary-700 shadow-sm'
                    : 'bg-transparent border-transparent hover:bg-surface-50 dark:hover:bg-surface-800/50'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <span
                    className={`font-semibold text-sm truncate ${
                      selected
                        ? 'text-primary-700 dark:text-primary-300'
                        : 'text-surface-800 dark:text-surface-200'
                    }`}
                  >
                    {tmpl.label}
                  </span>
                  {hasWeekdayOverrides(tmpl) && (
                    <span
                      className="shrink-0 text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-amber-100 dark:bg-amber-900/40 text-amber-700 dark:text-amber-200 border border-amber-300 dark:border-amber-700"
                      title="요일별로 다른 시간표를 사용합니다."
                    >
                      요일별
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-3 mt-1 text-xs text-surface-500 dark:text-surface-400">
                  <span className="inline-flex items-center gap-1">
                    <Clock className="w-3 h-3" aria-hidden="true" />
                    {countSlots(tmpl)}개 항목
                  </span>
                  <span className="inline-flex items-center gap-1" title="이번 달 연결된 이용자 수">
                    <Users className="w-3 h-3" aria-hidden="true" />
                    {userCount}명
                  </span>
                </div>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
