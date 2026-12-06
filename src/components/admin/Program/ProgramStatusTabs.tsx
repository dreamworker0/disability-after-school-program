import React, { memo } from 'react';
import type { ProgramStatusFilter } from '../../../hooks/programManager/useProgramCalculations';

interface ProgramStatusTabsProps {
  value: ProgramStatusFilter;
  onChange: (value: ProgramStatusFilter) => void;
  counts: { all: number; active: number; inactive: number };
}

const TABS: { key: ProgramStatusFilter; label: string; ariaLabel: string }[] = [
  { key: 'all', label: '전체', ariaLabel: '전체 프로그램 보기' },
  { key: 'active', label: '활성', ariaLabel: '활성 프로그램만 보기' },
  { key: 'inactive', label: '비활성', ariaLabel: '비활성 프로그램만 보기' },
];

export default memo(function ProgramStatusTabs({ value, onChange, counts }: ProgramStatusTabsProps) {
  return (
    <div role="tablist" aria-label="프로그램 활성 상태 필터" className="flex gap-2 flex-wrap">
      {TABS.map(({ key, label, ariaLabel }) => {
        const isSelected = value === key;
        return (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={isSelected}
            aria-label={ariaLabel}
            onClick={() => onChange(key)}
            className={`px-4 py-2 min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-full text-sm font-semibold transition-all duration-200 border ${
              isSelected
                ? 'bg-primary-500 text-white border-primary-500 shadow-md shadow-primary-200 dark:shadow-primary-900/30'
                : 'bg-white dark:bg-surface-800 text-surface-600 dark:text-surface-400 border-surface-200 dark:border-surface-700 hover:border-primary-300 dark:hover:border-primary-700 hover:text-primary-600 dark:hover:text-primary-400'
            }`}
          >
            {label}
            <span
              className={`text-xs px-1.5 py-0.5 rounded-full font-medium ${
                isSelected
                  ? 'bg-white/20 text-white'
                  : 'bg-surface-100 dark:bg-surface-700 text-surface-500 dark:text-surface-300'
              }`}
            >
              {counts[key]}
            </span>
          </button>
        );
      })}
    </div>
  );
});
