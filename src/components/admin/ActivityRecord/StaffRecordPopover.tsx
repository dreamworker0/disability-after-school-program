import { useEffect, useRef } from 'react';
import { X, CheckCircle2, Clock, FileText, AlertCircle } from 'lucide-react';
import type { ActivityRecord } from '../../../types/activityRecord';
import type { User as AppUser } from '../../../types/user';

export interface StaffPopoverAnchor {
  top: number;
  left: number;
  right?: number;
}

interface StaffRecordPopoverProps {
  anchor: StaffPopoverAnchor;
  clientName: string;
  date: string;
  records: ActivityRecord[];
  employees: AppUser[];
  onClose: () => void;
  onToggleConfirm?: (recordId: string, currentStatus: string) => Promise<void>;
  maxRight?: number; // 팝오버 우측 경계 제한 (px, 달력 콘테이너 기준)
}

export function StaffRecordPopover({
  anchor,
  clientName,
  date,
  records,
  employees,
  onClose,
  onToggleConfirm,
  maxRight,
}: StaffRecordPopoverProps) {
  const ref = useRef<HTMLDivElement>(null);

  const getStaffName = (createdBy: string) => {
    const emp = employees.find(e => e.id === createdBy || e.uid === createdBy);
    return emp?.name || '직원';
  };

  // 외부 클릭 시 닫기
  useEffect(() => {
    const handleClick = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        onClose();
      }
    };
    // 다음 tick에 등록 (현재 클릭 이벤트 무시)
    const timer = setTimeout(() => {
      document.addEventListener('mousedown', handleClick);
    }, 0);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('mousedown', handleClick);
    };
  }, [onClose]);

  // ESC 키 닫기
  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handleKey);
    return () => document.removeEventListener('keydown', handleKey);
  }, [onClose]);

  // 화면 경계 보정: 맞다 오른쪽으로 나가면 왼쪽으로 이동
  useEffect(() => {
    if (!ref.current) return;
    const rect = ref.current.getBoundingClientRect();
    const rightLimit = maxRight ?? window.innerWidth - 8;
    const vpH = window.innerHeight;
    if (rect.right > rightLimit) {
      const newLeft = rightLimit - rect.width - 8;
      ref.current.style.left = `${Math.max(8, newLeft)}px`;
    }
    if (rect.bottom > vpH - 8) {
      ref.current.style.top = `${vpH - rect.height - 8}px`;
    }
  }, [maxRight]);

  // 결석은 확인 대상이 아니므로 미확인 건수에서 제외한다
  const pendingCount = records.filter(r => r.status !== 'completed' && r.status !== 'hidden' && r.status !== 'absent').length;

  return (
    <div
      ref={ref}
      role="presentation"
      style={{ top: anchor.top, left: anchor.left }}
      className="fixed z-[200] w-80 animate-fade-in"
      onClick={e => e.stopPropagation()}
      onKeyDown={e => e.stopPropagation()}
    >
      {/* 구글 캘린더 스타일 카드 */}
      <div className="bg-white dark:bg-surface-800 rounded-2xl shadow-2xl border border-surface-200 dark:border-surface-700 overflow-hidden">
        
        {/* 헤더 - 흔 배경 + 왼쪽 주황 악센트 바 */}
        <div className="px-4 pt-4 pb-3 flex items-start justify-between border-b border-surface-100 dark:border-surface-700/60 relative">
          <div className="absolute left-0 top-0 bottom-0 w-1 bg-amber-400 rounded-l-2xl" />
          <div className="pl-2">
            <p className="text-[10px] font-bold text-amber-500 dark:text-amber-400 uppercase tracking-wide mb-0.5">직원 기록</p>
            <h3 className="text-sm font-bold text-surface-900 dark:text-surface-100">{clientName}님 · {date}</h3>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded-lg hover:bg-surface-100 dark:hover:bg-surface-700 text-surface-400 hover:text-surface-700 dark:hover:text-surface-200 transition-colors shrink-0 mt-0.5"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* 미확인 건수 뱃지 */}
        {pendingCount > 0 && (
          <div className="px-4 py-2 bg-amber-50 dark:bg-amber-900/20 border-b border-amber-100 dark:border-amber-800/30 flex items-center gap-2">
            <Clock className="w-3.5 h-3.5 text-amber-500 shrink-0" />
            <span className="text-xs font-semibold text-amber-700 dark:text-amber-400">
              미확인 {pendingCount}건 검토 필요
            </span>
          </div>
        )}

        {/* 기록 목록 */}
        <div className="max-h-72 overflow-y-auto p-3 space-y-2">
          {records.length === 0 ? (
            <div className="px-4 py-6 text-center text-sm text-surface-400 dark:text-surface-500">
              기록이 없습니다.
            </div>
          ) : (
            records.map((r, idx) => (
              <div key={r.id || idx} className="bg-surface-50 dark:bg-surface-700/40 rounded-xl border border-surface-200 dark:border-surface-600/60 px-3 py-2.5 space-y-2">
                {/* 제출자 & 시간 & 확인 */}
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="text-sm font-bold text-surface-800 dark:text-surface-200 truncate">
                      👤 {getStaffName(r.createdBy)}
                    </span>
                    {r.timeSlot && (
                      <span className="shrink-0 px-1.5 py-0.5 bg-surface-100 dark:bg-surface-700 rounded text-surface-600 dark:text-surface-300 font-semibold text-[10px]">
                        {r.timeSlot}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-[10px] text-surface-400 dark:text-surface-500">
                      {r.createdAt
                        ? new Date(r.createdAt).toLocaleString('ko-KR', {
                            month: '2-digit',
                            day: '2-digit',
                            hour: '2-digit',
                            minute: '2-digit',
                          })
                        : ''}
                    </span>
                    {/* 결석은 확인 대상이 아니므로 체크박스를 표시하지 않는다 */}
                    {r.status !== 'absent' && (
                      <label className="flex items-center gap-1 cursor-pointer">
                        <input
                          type="checkbox"
                          className="w-3.5 h-3.5 rounded border-surface-300 text-primary-500 focus:ring-primary-500/30 cursor-pointer"
                          checked={r.status === 'completed'}
                          onChange={() =>
                            r.id && onToggleConfirm?.(r.id, r.status || 'pending_review')
                          }
                        />
                        <span className="text-xs font-semibold text-surface-600 dark:text-surface-400">
                          {r.status === 'completed' ? (
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
                          ) : (
                            '확인'
                          )}
                        </span>
                      </label>
                    )}
                  </div>
                </div>

                {/* 결석 라벨 */}
                {r.status === 'absent' && (
                  <div className="flex items-center gap-1.5 text-xs font-bold text-amber-700 dark:text-amber-400">
                    <AlertCircle className="w-3.5 h-3.5" /> 결석
                  </div>
                )}

                {/* 등원/하원 */}
                {(r.arrivalTime || r.departureTime || r.startTime || r.endTime) && (
                  <div className="flex gap-4">
                    {(r.arrivalTime || r.startTime) && (
                      <div>
                        <span className="text-[10px] text-surface-400 font-semibold block">🚌 등원</span>
                        <span className="text-xs font-bold text-surface-800 dark:text-surface-200">
                          {r.arrivalTime || r.startTime}
                        </span>
                      </div>
                    )}
                    {(r.departureTime || r.endTime) && (
                      <div>
                        <span className="text-[10px] text-surface-400 font-semibold block">🏠 하원</span>
                        <span className="text-xs font-bold text-surface-800 dark:text-surface-200">
                          {r.departureTime || r.endTime}
                        </span>
                      </div>
                    )}
                  </div>
                )}

                {/* 활동 내용 */}
                {r.supportContent && (
                  <div>
                    <span className="text-[10px] text-surface-400 font-semibold flex items-center gap-1 mb-0.5">
                      <FileText className="w-2.5 h-2.5" /> 활동 내용 및 관찰 기록
                    </span>
                    <p className="text-xs text-surface-700 dark:text-surface-300 whitespace-pre-wrap leading-relaxed bg-surface-50 dark:bg-surface-700/40 rounded-lg p-2">
                      {r.supportContent}
                    </p>
                  </div>
                )}

                {/* 활동 내용(추가) */}
                {r.activityContent && (
                  <div>
                    <span className="text-[10px] text-surface-400 font-semibold block mb-0.5">📋 활동 내용(추가)</span>
                    <p className="text-xs text-surface-700 dark:text-surface-300 whitespace-pre-wrap leading-relaxed bg-surface-50 dark:bg-surface-700/40 rounded-lg p-2">
                      {r.activityContent}
                    </p>
                  </div>
                )}

                {/* 관찰 기록 */}
                {r.observationNote && (
                  <div>
                    <span className="text-[10px] text-surface-400 font-semibold block mb-0.5">🔍 관찰 기록</span>
                    <p className="text-xs text-surface-700 dark:text-surface-300 whitespace-pre-wrap leading-relaxed bg-surface-50 dark:bg-surface-700/40 rounded-lg p-2">
                      {r.observationNote}
                    </p>
                  </div>
                )}

                {/* 메모 (결석 기록은 결석 사유와 중복되므로 숨김) */}
                {r.activityNote && r.status !== 'absent' && (
                  <div>
                    <span className="text-[10px] text-surface-400 font-semibold block mb-0.5">💬 메모</span>
                    <p className="text-xs text-surface-700 dark:text-surface-300 whitespace-pre-wrap leading-relaxed bg-surface-50 dark:bg-surface-700/40 rounded-lg p-2">
                      {r.activityNote}
                    </p>
                  </div>
                )}

                {/* 결석 사유 / 특이사항 */}
                {r.specialNote && (
                  <div>
                    <span className="text-[10px] text-surface-400 font-semibold block mb-0.5">
                      {r.status === 'absent' ? '📌 결석 사유' : '📌 특이사항'}
                    </span>
                    <p className="text-xs text-surface-700 dark:text-surface-300 whitespace-pre-wrap leading-relaxed bg-surface-50 dark:bg-surface-700/40 rounded-lg p-2">
                      {r.specialNote}
                    </p>
                  </div>
                )}

                {/* 내용 없음 */}
                {r.status !== 'absent' && !r.specialNote &&
                  !r.arrivalTime && !r.departureTime && !r.startTime && !r.endTime &&
                  !r.supportContent && !r.activityContent && !r.observationNote && !r.activityNote && (
                  <p className="text-[10px] text-surface-400 italic">기록된 내용이 없습니다.</p>
                )}
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
