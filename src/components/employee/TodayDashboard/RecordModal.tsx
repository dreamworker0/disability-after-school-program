import { useId, useRef } from 'react';
import { useDialogFocus } from '../../../hooks/useDialogFocus';
import { X, Lock } from 'lucide-react';

export type ModalState = {
  mode: 'create' | 'edit';
  source: 'plan' | 'matching';
  beneficiaryId: string;
  planId?: string;
  recordId?: string;
  defaultStartTime: string;
  defaultEndTime: string;
};

export interface RecordFormData {
  bodyTemp: string;
  supportContent: string;
  notes: string;
  startTime: string;
  endTime: string;
  /** 출결 상태. 'absent'면 등원/하원·활동 대신 결석 사유를 입력한다. */
  attendance: 'present' | 'absent';
}

interface RecordModalProps {
  activeModal: ModalState;
  onClose: () => void;
  onSave: (e: React.FormEvent) => void;
  isReadOnly: boolean;
  recordData: RecordFormData;
  setRecordData: React.Dispatch<React.SetStateAction<RecordFormData>>;
  beneficiaryName: string;
}

export default function RecordModal({
  activeModal,
  onClose,
  onSave,
  isReadOnly,
  recordData,
  setRecordData,
  beneficiaryName,
}: RecordModalProps) {
  const fieldId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  useDialogFocus(dialogRef, true);
  // 현재 시각을 'HH:mm'으로 반환 ("지금" 버튼용)
  const nowHHmm = () => {
    const d = new Date();
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  };
  return (
    <div className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-sm animate-fade-in p-0 sm:p-4">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${fieldId}-title`}
        className="outline-none bg-white dark:bg-surface-900 rounded-t-2xl sm:rounded-2xl shadow-xl w-full sm:max-w-2xl overflow-hidden flex flex-col max-h-[90vh] animate-slide-up sm:animate-none"
      >
        <div className="p-5 border-b border-surface-100 dark:border-surface-800 flex justify-between items-center bg-surface-50/50 dark:bg-surface-800/30 shrink-0">
          <div>
            <h3 id={`${fieldId}-title`} className="text-lg font-bold text-surface-900 dark:text-surface-50">
              {isReadOnly ? '활동 일지 확인' : activeModal.mode === 'edit' ? '활동 일지 수정' : '활동 일지 작성'}
            </h3>
            <p className="text-sm text-surface-500 dark:text-surface-400 mt-0.5">
              {beneficiaryName} 당사자
            </p>
          </div>
          <button type="button" onClick={onClose} aria-label="닫기" className="p-2 text-surface-400 hover:text-surface-600 hover:bg-surface-100 dark:hover:bg-surface-800 rounded-lg">
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>
        
        <form id="record-form" onSubmit={onSave} className="flex flex-col flex-1 min-h-0 overflow-hidden">
          <div className="p-5 flex-1 flex flex-col gap-4 overflow-y-auto min-h-0">
            {isReadOnly && (
              <div className="flex items-center gap-2 px-3 py-2 bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-700/40 rounded-xl text-sm text-amber-700 dark:text-amber-400">
                <Lock className="w-4 h-4 shrink-0" />
                <span>7일 이전 기록은 수정할 수 없습니다.</span>
              </div>
            )}

            {/* 출결 상태 토글 (출석 / 결석) */}
            <div>
              <span id={`${fieldId}-attendance`} className="block text-sm font-semibold text-surface-700 dark:text-surface-300 mb-1.5">
                출결 상태
              </span>
              <div role="group" aria-labelledby={`${fieldId}-attendance`} className="grid grid-cols-2 gap-2 p-1 bg-surface-100 dark:bg-surface-800 rounded-xl">
                {(['present', 'absent'] as const).map(opt => {
                  const active = recordData.attendance === opt;
                  const isAbsentOpt = opt === 'absent';
                  return (
                    <button
                      key={opt}
                      type="button"
                      disabled={isReadOnly}
                      aria-pressed={active}
                      onClick={() => !isReadOnly && setRecordData({ ...recordData, attendance: opt })}
                      className={`py-2.5 rounded-lg text-sm font-semibold transition-colors ${
                        active
                          ? isAbsentOpt
                            ? 'bg-amber-500 text-white shadow-sm'
                            : 'bg-white dark:bg-surface-900 text-primary-600 dark:text-primary-400 shadow-sm'
                          : 'text-surface-500 dark:text-surface-400 hover:text-surface-700 dark:hover:text-surface-200'
                      } ${isReadOnly ? 'cursor-not-allowed' : ''}`}
                    >
                      {isAbsentOpt ? '결석' : '출석'}
                    </button>
                  );
                })}
              </div>
            </div>

            {recordData.attendance === 'absent' ? (
              /* 결석 사유 (자유 서술) */
              <div className="flex flex-col flex-1 min-h-[200px]">
                <label htmlFor={`${fieldId}-absence-reason`} className="block text-sm font-semibold text-surface-700 dark:text-surface-300 mb-1.5">
                  결석 사유
                </label>
                <textarea
                  id={`${fieldId}-absence-reason`}
                  readOnly={isReadOnly}
                  className={`input w-full flex-1 min-h-[200px] resize-none leading-relaxed p-4 text-base ${
                    isReadOnly
                      ? 'bg-surface-100 dark:bg-surface-800 text-surface-500 dark:text-surface-400 cursor-not-allowed'
                      : 'bg-amber-50/60 dark:bg-amber-900/10'
                  }`}
                  value={recordData.notes}
                  onChange={e => !isReadOnly && setRecordData({ ...recordData, notes: e.target.value })}
                  placeholder={isReadOnly ? '(사유 없음)' : '결석 사유를 자유롭게 입력하세요. (예: 병결 — 감기로 결석, 가정 사정 등)'}
                />
              </div>
            ) : (
              <>
                {/* 등원 / 하원 시간 (모두 선택 — 필요한 것만 입력) */}
                <div className="flex flex-col sm:flex-row gap-3">
                  <div className="flex-1 min-w-0">
                    <label htmlFor={`${fieldId}-start-time`} className="block text-sm font-semibold text-surface-700 dark:text-surface-300 mb-1.5">
                      🚌 등원 시간 <span className="text-surface-400 dark:text-surface-500 font-normal">(선택)</span>
                    </label>
                    <div className="flex gap-1.5">
                      <input
                        id={`${fieldId}-start-time`}
                        type="time"
                        disabled={isReadOnly}
                        className={`input flex-1 min-w-0 ${
                          isReadOnly
                            ? 'bg-surface-100 dark:bg-surface-800 text-surface-400 cursor-not-allowed'
                            : ''
                        }`}
                        value={recordData.startTime}
                        onChange={e => !isReadOnly && setRecordData({ ...recordData, startTime: e.target.value })}
                      />
                      {!isReadOnly && (
                        <button
                          type="button"
                          onClick={() => setRecordData({ ...recordData, startTime: nowHHmm() })}
                          className="shrink-0 px-3 rounded-lg text-sm font-semibold text-primary-600 dark:text-primary-400 bg-primary-50 dark:bg-primary-900/30 hover:bg-primary-100 dark:hover:bg-primary-900/50 transition-colors"
                        >
                          지금
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="flex-1 min-w-0">
                    <label htmlFor={`${fieldId}-end-time`} className="block text-sm font-semibold text-surface-700 dark:text-surface-300 mb-1.5">
                      🏠 하원 시간 <span className="text-surface-400 dark:text-surface-500 font-normal">(선택)</span>
                    </label>
                    <div className="flex gap-1.5">
                      <input
                        id={`${fieldId}-end-time`}
                        type="time"
                        disabled={isReadOnly}
                        className={`input flex-1 min-w-0 ${
                          isReadOnly
                            ? 'bg-surface-100 dark:bg-surface-800 text-surface-400 cursor-not-allowed'
                            : ''
                        }`}
                        value={recordData.endTime}
                        onChange={e => !isReadOnly && setRecordData({ ...recordData, endTime: e.target.value })}
                      />
                      {!isReadOnly && (
                        <button
                          type="button"
                          onClick={() => setRecordData({ ...recordData, endTime: nowHHmm() })}
                          className="shrink-0 px-3 rounded-lg text-sm font-semibold text-primary-600 dark:text-primary-400 bg-primary-50 dark:bg-primary-900/30 hover:bg-primary-100 dark:hover:bg-primary-900/50 transition-colors"
                        >
                          지금
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                {/* 활동 내용 및 관찰 기록 */}
                <div className="flex flex-col flex-1 min-h-[200px]">
                  <label htmlFor={`${fieldId}-support-content`} className="block text-sm font-semibold text-surface-700 dark:text-surface-300 mb-1.5">
                    활동 내용 및 관찰 기록 <span className="text-surface-400 dark:text-surface-500 font-normal">(선택)</span>
                  </label>
                  <textarea
                    id={`${fieldId}-support-content`}
                    readOnly={isReadOnly}
                    className={`input w-full flex-1 min-h-[200px] resize-none leading-relaxed p-4 text-base ${
                      isReadOnly
                        ? 'bg-surface-100 dark:bg-surface-800 text-surface-500 dark:text-surface-400 cursor-not-allowed'
                        : 'bg-surface-50 dark:bg-surface-800/50'
                    }`}
                    value={recordData.supportContent}
                    onChange={e => !isReadOnly && setRecordData({ ...recordData, supportContent: e.target.value })}
                    placeholder={isReadOnly ? '(기록 없음)' : '당일 활동에 대한 자유로운 의견, 제공한 서비스, 당사자의 건강 및 심리상태 등 다양한 정보를 편하게 남겨주세요.'}
                  />
                </div>

                {!isReadOnly && (
                  <p className="text-xs text-surface-500 dark:text-surface-400 -mt-1">
                    ℹ 필요한 항목만 입력하고 저장해도 됩니다. (예: 등원만 먼저 기록 → 나중에 다시 열어 하원·활동 추가)
                  </p>
                )}
              </>
            )}
          </div>

          <div className="p-5 border-t border-surface-100 dark:border-surface-800 flex justify-end gap-3 pb-[calc(1.25rem+env(safe-area-inset-bottom,0px))] shrink-0 bg-white dark:bg-surface-900 mt-auto">
            <button type="button" onClick={onClose} className="btn btn-outline flex-1 sm:flex-none">
              {isReadOnly ? '닫기' : '취소'}
            </button>
            {!isReadOnly && (
              <button type="submit" className="btn btn-primary flex-1 sm:flex-none">
                {recordData.attendance === 'absent'
                  ? (activeModal.mode === 'edit' ? '결석 수정 저장' : '결석 등록 완료')
                  : (activeModal.mode === 'edit' ? '수정 저장' : '일지 등록 완료')}
              </button>
            )}
          </div>
        </form>
      </div>
    </div>
  );
}
