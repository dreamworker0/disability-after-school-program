import React, { useState, useEffect, useMemo, useId } from 'react';
import { X, Calendar as CalendarIcon, Clock, BookOpen, AlertCircle, RefreshCw, Users, FileText, Eye } from 'lucide-react';
import type { CommonProgramInsertPreview, CommonProgramChangeParams } from '../../../hooks/useActivityRecordManager';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (params: CommonProgramChangeParams) => Promise<void>;
  groups: string[];
  getPreview: (group: string, date: string, startTime: string, endTime: string, program: string) => CommonProgramInsertPreview[];
  dateBounds: { min: string; max: string };
  programs: string[];
}

export default function ActivityRecordCommonProgramModal({
  isOpen,
  onClose,
  onSubmit,
  groups,
  getPreview,
  dateBounds,
  programs
}: Props) {
  const [date, setDate] = useState<string>('');
  const [selectedGroup, setSelectedGroup] = useState<string>('');
  const [winStart, setWinStart] = useState<string>('');
  const [winEnd, setWinEnd] = useState<string>('');
  const [program, setProgram] = useState<string>('');
  const [reason, setReason] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const fieldId = useId();

  const windowInvalid = !winStart || !winEnd || winStart >= winEnd;
  const windowReady = !!selectedGroup && !!date && !windowInvalid;

  const preview = useMemo(() => {
    if (!windowReady) return [];
    return getPreview(selectedGroup, date, winStart, winEnd, program);
  }, [windowReady, selectedGroup, date, winStart, winEnd, program, getPreview]);

  const splitCount = preview.filter(p => p.kind === 'split').length;
  const createCount = preview.filter(p => p.kind === 'create').length;

  useEffect(() => {
    if (isOpen) {
      setDate('');
      setWinStart('');
      setWinEnd('');
      setProgram('');
      setReason('');
      setSelectedGroup(groups.length > 0 ? groups[0] : '');
    }
  }, [isOpen, groups]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!date || !selectedGroup || windowInvalid || !program.trim() || !reason.trim() || preview.length === 0) return;
    setIsSubmitting(true);
    try {
      await onSubmit({ date, group: selectedGroup, startTime: winStart, endTime: winEnd, program: program.trim(), reason: reason.trim() });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-surface-900/50 backdrop-blur-sm z-[70] flex items-center justify-center p-4">
      <div className="bg-white dark:bg-surface-800 rounded-2xl shadow-xl w-full max-w-md max-h-[90vh] flex flex-col overflow-hidden animate-in fade-in zoom-in duration-200">
        <div className="flex items-center justify-between p-6 border-b border-surface-100 dark:border-surface-700 bg-surface-50 dark:bg-surface-800/50 shrink-0">
          <div>
            <h2 className="text-xl font-bold text-surface-900 dark:text-surface-50 flex items-center gap-2">
              <RefreshCw className="w-5 h-5 text-primary-500" />
              공통 프로그램 변경
            </h2>
            <p className="text-sm text-surface-500 dark:text-surface-400 mt-1">선택한 반 구성원의 하루 일정에 프로그램을 끼워넣습니다. 겹치는 기존 기록은 시간대가 쪼개집니다.</p>
          </div>
          <button
            onClick={onClose}
            className="p-2 text-surface-400 hover:text-surface-600 dark:hover:text-surface-300 rounded-full hover:bg-surface-100 dark:hover:bg-surface-700 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col min-h-0 flex-1">
          <div className="p-6 space-y-5 overflow-y-auto">
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label htmlFor={`${fieldId}-date`} className="flex items-center text-sm font-medium text-surface-700 dark:text-surface-300 mb-2">
                  <CalendarIcon className="w-4 h-4 mr-2 text-surface-400" />
                  적용 날짜 <span className="text-red-500 ml-1">*</span>
                </label>
                <input
                  id={`${fieldId}-date`}
                  type="date"
                  required
                  value={date}
                  min={dateBounds.min}
                  max={dateBounds.max}
                  onChange={e => setDate(e.target.value)}
                  className="input"
                />
              </div>
              <div>
                <label htmlFor={`${fieldId}-group`} className="flex items-center text-sm font-medium text-surface-700 dark:text-surface-300 mb-2">
                  <Users className="w-4 h-4 mr-2 text-surface-400" />
                  반 <span className="text-red-500 ml-1">*</span>
                </label>
                {groups.length > 0 ? (
                  <select id={`${fieldId}-group`} required value={selectedGroup} onChange={e => setSelectedGroup(e.target.value)} className="input">
                    {groups.map(g => <option key={g} value={g}>{g}</option>)}
                  </select>
                ) : (
                  <p className="text-sm text-surface-500 bg-surface-50 dark:bg-surface-900 border border-surface-200 dark:border-surface-700 rounded-lg p-3 text-center">편성된 반 없음</p>
                )}
              </div>
            </div>

            <div>
              <span id={`${fieldId}-window`} className="flex items-center text-sm font-medium text-surface-700 dark:text-surface-300 mb-2">
                <Clock className="w-4 h-4 mr-2 text-surface-400" />
                활동 시간 <span className="text-red-500 ml-1">*</span>
              </span>
              <div role="group" aria-labelledby={`${fieldId}-window`} className="flex items-center gap-2">
                <input type="time" value={winStart} onChange={e => setWinStart(e.target.value)} className="input" aria-label="시작 시간" />
                <span className="text-surface-400">~</span>
                <input type="time" value={winEnd} onChange={e => setWinEnd(e.target.value)} className="input" aria-label="종료 시간" />
              </div>
              {winStart && winEnd && windowInvalid && (
                <p className="text-xs text-red-500 flex items-center gap-1 mt-1">
                  <AlertCircle className="w-3 h-3 shrink-0" /> 시작이 종료보다 빨라야 합니다.
                </p>
              )}
              <p className="text-xs text-surface-400 mt-1">이 시간에 겹치는 기존 기록은 앞/뒤로 쪼개지고, 비어 있으면 새로 추가됩니다.</p>
            </div>

            <div>
              <label htmlFor={`${fieldId}-program`} className="flex items-center text-sm font-medium text-surface-700 dark:text-surface-300 mb-2">
                <BookOpen className="w-4 h-4 mr-2 text-surface-400" />
                넣을 프로그램명 <span className="text-red-500 ml-1">*</span>
              </label>
              <input
                id={`${fieldId}-program`}
                type="text"
                required
                value={program}
                onChange={e => setProgram(e.target.value)}
                list="common-program-record-suggestions"
                placeholder="프로그램명 입력"
                className="input"
              />
              <datalist id="common-program-record-suggestions">
                {programs.map(p => <option key={p} value={p} />)}
              </datalist>
            </div>

            <div>
              <span id={`${fieldId}-preview`} className="flex items-center text-sm font-medium text-surface-700 dark:text-surface-300 mb-2">
                <Eye className="w-4 h-4 mr-2 text-surface-400" />
                적용 미리보기
                {windowReady && preview.length > 0 && (
                  <span className="ml-2 text-xs font-semibold text-primary-600 dark:text-primary-400">
                    {preview.length}명 (분할 {splitCount} · 신규 {createCount})
                  </span>
                )}
              </span>
              <div role="group" aria-labelledby={`${fieldId}-preview`} className="bg-surface-50 dark:bg-surface-900 border border-surface-200 dark:border-surface-700 rounded-lg p-3 max-h-44 overflow-y-auto">
                {!windowReady ? (
                  <p className="text-sm text-surface-500 text-center py-2">날짜·반·활동 시간을 입력하면 대상이 표시됩니다.</p>
                ) : preview.length === 0 ? (
                  <p className="text-sm text-surface-500 text-center py-2">해당 반 구성원이 없습니다.</p>
                ) : (
                  <ul className="space-y-1.5">
                    {preview.map(p => (
                      <li key={p.beneficiaryId} className="text-sm flex items-start gap-2">
                        <span className={`text-[10px] font-semibold px-1.5 py-0.5 rounded mt-0.5 shrink-0 ${p.kind === 'create' ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300' : 'bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300'}`}>
                          {p.kind === 'create' ? '신규' : '분할'}
                        </span>
                        <span className="min-w-0">
                          <span className="font-medium text-surface-800 dark:text-surface-200">{p.name || '(이름 없음)'}</span>
                          <span className="text-surface-500 dark:text-surface-400"> · {p.changes.join(', ')}</span>
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>

            <div>
              <label htmlFor={`${fieldId}-reason`} className="flex items-center text-sm font-medium text-surface-700 dark:text-surface-300 mb-2">
                <FileText className="w-4 h-4 mr-2 text-surface-400" />
                변경 사유 <span className="text-red-500 ml-1">*</span>
              </label>
              <textarea
                id={`${fieldId}-reason`}
                required
                value={reason}
                onChange={e => setReason(e.target.value)}
                rows={2}
                placeholder="예: 강사 사정으로 프로그램 대체"
                className="input resize-none"
              />
            </div>

            <div className="bg-amber-50 dark:bg-amber-900/20 text-amber-800 dark:text-amber-200 p-4 rounded-xl flex items-start gap-3">
              <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
              <div className="text-sm">
                <p className="font-semibold mb-1">안내</p>
                <p>반 구성원 전원에게 적용됩니다. 겹치는 기록은 시간이 쪼개지고, 비어 있는 구성원에게는 <span className="font-bold underline">새 기록이 생성</span>됩니다.</p>
              </div>
            </div>
          </div>

          <div className="flex gap-3 p-6 border-t border-surface-100 dark:border-surface-700 shrink-0">
            <button type="button" onClick={onClose} className="btn btn-outline flex-1" disabled={isSubmitting}>취소</button>
            <button
              type="submit"
              className="btn btn-primary flex-1"
              disabled={!date || !selectedGroup || windowInvalid || !program.trim() || !reason.trim() || preview.length === 0 || isSubmitting}
            >
              {isSubmitting ? '적용 중...' : '일괄 적용하기'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
