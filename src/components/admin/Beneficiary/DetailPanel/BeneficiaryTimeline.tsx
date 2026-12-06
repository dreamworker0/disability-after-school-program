import React from 'react';
import type { Beneficiary } from '../../../../types/beneficiary';

interface Props {
  selectedB: Beneficiary;
}

function BeneficiaryTimeline({ selectedB }: Props) {
  return (
    <>
      {/* 변경 이력 타임라인 */}
      {selectedB.history && selectedB.history.length > 0 && (
        <div className="border-t border-surface-200 dark:border-surface-700 pt-6">
          <h5 className="font-bold text-xs text-primary-600 dark:text-primary-400 uppercase tracking-wider mb-4">변경 이력 (적용 히스토리)</h5>
          <div className="relative border-l-2 border-primary-200 dark:border-primary-800 ml-2 space-y-5">
            {selectedB.history
              .slice()
              .sort((a, b) => b.appliedYearMonth.localeCompare(a.appliedYearMonth))
              .map((h, i) => {
                const isCurrentActive = h.isActive;
                return (
                  <div key={i} className="relative pl-6 group">
                    <span className="absolute -left-[7px] top-1.5 flex h-3 w-3 items-center justify-center rounded-full bg-primary-500 ring-4 ring-white dark:ring-surface-900 group-hover:scale-110 transition-transform"></span>
                    <div className="flex flex-col gap-1.5 p-3.5 bg-surface-50 dark:bg-surface-800/30 rounded-xl border border-surface-200 dark:border-surface-700 hover:border-primary-400/50 dark:hover:border-primary-500/30 transition-all shadow-sm">
                      <div className="flex items-center justify-between flex-wrap gap-2">
                        <span className="text-xs font-extrabold text-primary-600 dark:text-primary-400">{h.appliedYearMonth} 적용분부터</span>
                        {h.updatedAt && (
                          <span className="text-[10px] text-surface-400 font-medium">
                            {new Date(h.updatedAt).toLocaleDateString('ko-KR')} 기록
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5 flex-wrap mt-1">
                        <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold bg-primary-50 text-primary-600 dark:bg-primary-900/30 dark:text-primary-400 border border-primary-200/50 dark:border-primary-800/50">
                          배정 {h.allottedHours}시간
                        </span>
                        <span className={`inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold border ${
                          isCurrentActive 
                            ? 'bg-emerald-50 text-emerald-600 border-emerald-200/50 dark:bg-emerald-900/20 dark:text-emerald-400 dark:border-emerald-800/30' 
                            : 'bg-rose-50 text-rose-600 border-rose-200/50 dark:bg-rose-900/20 dark:text-rose-400 dark:border-rose-800/30'
                        }`}>
                          {isCurrentActive ? '활성' : '비활성'}
                        </span>
                      </div>
                      {h.reason && (
                        <div className="mt-2 text-[11px] text-surface-500 dark:text-surface-400 bg-white dark:bg-surface-800/40 p-2 rounded-lg border border-surface-150 dark:border-surface-700/50 italic">
                          사유: {h.reason}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
          </div>
        </div>
      )}
    </>
  );
}

export default React.memo(BeneficiaryTimeline);
