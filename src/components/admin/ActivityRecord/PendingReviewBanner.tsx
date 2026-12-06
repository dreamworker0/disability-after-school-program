import { useState } from 'react';
import { FileText, ChevronDown } from 'lucide-react';
import type { ActivityRecord } from '../../../types/activityRecord';
import type { User as AppUser } from '../../../types/user';

interface PendingReviewBannerProps {
  pendingRecords: ActivityRecord[];
  employees: AppUser[];
  onToggleConfirm?: (recordId: string, currentStatus: string) => Promise<void>;
}

export function PendingReviewBanner({ pendingRecords, employees, onToggleConfirm }: PendingReviewBannerProps) {
  const [expanded, setExpanded] = useState(true);

  const getStaffName = (createdBy: string) => {
    const emp = employees.find(e => e.id === createdBy || e.uid === createdBy);
    return emp?.name || '직원';
  };

  return (
    <div className="w-full">
      {/* 배너 헤더 */}
      <div className="flex justify-between items-center w-full gap-2 mb-2">
        <h2 className="text-lg font-bold text-surface-900 dark:text-surface-100 flex items-center gap-2 whitespace-nowrap">
          <FileText className="w-5 h-5 text-primary-500 shrink-0" />
          <span>직원 기록</span>
          <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400 ml-1">
            미확인 {pendingRecords.filter(r => r.status === 'pending_review').length}건
          </span>
        </h2>
        <button
          onClick={() => setExpanded(prev => !prev)}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold text-primary-700 bg-primary-50 border border-primary-200 hover:bg-primary-100 hover:border-primary-300 dark:text-primary-300 dark:bg-primary-900/30 dark:border-primary-800/50 dark:hover:bg-primary-900/50 transition-all shadow-sm shrink-0"
        >
          {expanded ? '내용 숨기기' : '내용 보기'}
          <ChevronDown className={`w-3.5 h-3.5 transition-transform duration-200 ${expanded ? 'rotate-180' : ''}`} />
        </button>
      </div>

      {/* 상세 내용 (토글) */}
      {expanded && (
        <div className="mt-3 divide-y divide-surface-100 dark:divide-surface-800 animate-fade-in border-t border-surface-100 dark:border-surface-800">
          {pendingRecords.map((r, idx) => (
            <div key={r.id || idx} className="py-4 space-y-3">
              {/* 제출자 & 시간대 */}
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="text-sm font-bold text-surface-800 dark:text-surface-200 flex items-center gap-1">
                  👤 {getStaffName(r.createdBy)}
                  {r.timeSlot && (
                    <span className="ml-1.5 px-2 py-0.5 bg-surface-100 dark:bg-surface-800 rounded text-surface-700 dark:text-surface-300 font-semibold text-xs">
                      {r.timeSlot}
                    </span>
                  )}
                </span>
                <div className="flex items-center gap-3">
                  <span className="text-xs text-surface-500 dark:text-surface-400">
                    {r.createdAt ? new Date(r.createdAt).toLocaleString('ko-KR', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }) : ''}
                  </span>
                  <label className="flex items-center gap-1.5 cursor-pointer text-sm font-semibold text-surface-600 hover:text-primary-600 transition-colors bg-surface-100 dark:bg-surface-800 px-2 py-1.5 rounded-md border border-surface-200 dark:border-surface-700">
                    <input 
                      type="checkbox" 
                      className="w-4 h-4 rounded border-surface-300 text-primary-500 focus:ring-primary-500/30"
                      checked={r.status === 'completed'}
                      onChange={() => r.id && onToggleConfirm?.(r.id, r.status || 'pending_review')}
                    />
                    확인
                  </label>
                </div>
              </div>

              {/* 등원 / 하원 시간 */}
              {(r.arrivalTime || r.departureTime || r.startTime || r.endTime) && (
                <div className="flex gap-6">
                  {(r.arrivalTime || r.startTime) && (
                    <div>
                      <span className="text-xs text-surface-500 dark:text-surface-400 font-semibold block mb-0.5">🚌 등원</span>
                      <span className="text-sm font-bold text-surface-900 dark:text-surface-100">{r.arrivalTime || r.startTime}</span>
                    </div>
                  )}
                  {(r.departureTime || r.endTime) && (
                    <div>
                      <span className="text-xs text-surface-500 dark:text-surface-400 font-semibold block mb-0.5">🏠 하원</span>
                      <span className="text-sm font-bold text-surface-900 dark:text-surface-100">{r.departureTime || r.endTime}</span>
                    </div>
                  )}
                </div>
              )}

              {/* 활동 내용 및 관찰 기록 */}
              {r.supportContent && (
                <div>
                  <span className="text-xs text-surface-500 dark:text-surface-400 font-semibold block mb-1">📝 활동 내용 및 관찰 기록</span>
                  <p className="text-sm text-surface-800 dark:text-surface-200 whitespace-pre-wrap leading-relaxed bg-surface-50/50 dark:bg-surface-800/30 rounded-lg p-3">
                    {r.supportContent}
                  </p>
                </div>
              )}

              {/* 활동 내용(추가) */}
              {r.activityContent && (
                <div>
                  <span className="text-xs text-surface-500 dark:text-surface-400 font-semibold block mb-1">📋 활동 내용(추가)</span>
                  <p className="text-sm text-surface-800 dark:text-surface-200 whitespace-pre-wrap leading-relaxed bg-surface-50/50 dark:bg-surface-800/30 rounded-lg p-3">
                    {r.activityContent}
                  </p>
                </div>
              )}

              {/* 관찰 기록 */}
              {r.observationNote && (
                <div>
                  <span className="text-xs text-surface-500 dark:text-surface-400 font-semibold block mb-1">🔍 관찰 기록</span>
                  <p className="text-sm text-surface-800 dark:text-surface-200 whitespace-pre-wrap leading-relaxed bg-surface-50/50 dark:bg-surface-800/30 rounded-lg p-3">
                    {r.observationNote}
                  </p>
                </div>
              )}

              {/* 메모 */}
              {r.activityNote && (
                <div>
                  <span className="text-xs text-surface-500 dark:text-surface-400 font-semibold block mb-1">💬 메모</span>
                  <p className="text-sm text-surface-800 dark:text-surface-200 whitespace-pre-wrap leading-relaxed bg-surface-50/50 dark:bg-surface-800/30 rounded-lg p-3">
                    {r.activityNote}
                  </p>
                </div>
              )}

              {!r.arrivalTime && !r.departureTime && !r.startTime && !r.endTime && !r.supportContent && !r.activityContent && !r.observationNote && !r.activityNote && (
                <p className="text-xs text-surface-400 dark:text-surface-500 italic">기록된 내용이 없습니다.</p>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
