import { useState, useMemo, useEffect, useId } from 'react';
import { X, CalendarX2, AlertTriangle, Undo2, Check } from 'lucide-react';
import { format, parseISO } from 'date-fns';
import { ko } from 'date-fns/locale';
import toast from '../../lib/toast';
import type { Beneficiary } from '../../types/beneficiary';
import type { ActivityRecord } from '../../types/activityRecord';
import type { ScheduleSetting } from '../../types/scheduleSetting';
import { bulkAbsenceDocId, bulkCreateAbsenceRecords, deleteBulkAbsenceRecords, planBulkAbsenceRevert } from '../../lib/firestore/bulkAbsence';
import { useConfirm } from '../../hooks/useConfirm';
import { computeBulkAbsenceTargetInfo, listBulkAbsenceTargetDays } from '../../lib/bulkAbsenceDates';
import { logger } from '../../lib/logger';

interface BulkAbsenceModalProps {
  isOpen: boolean;
  onClose: () => void;
  beneficiaries: Beneficiary[];
  records: ActivityRecord[];
  setRecords: React.Dispatch<React.SetStateAction<ActivityRecord[]>>;
  organizationId: string;
  userId: string;
  holidays: Record<string, string>;
  templateSlots: string[];
  /** 주말 제외 여부 판단용 설정 이력 (설정 > 활동계획 기본 설정) */
  scheduleSettings: ScheduleSetting[];
}

const REASON_PRESETS = ['여행', '가족행사', '병원입원', '가정사정'];

type ModalStep = 'input' | 'confirm';

export default function BulkAbsenceModal({
  isOpen,
  onClose,
  beneficiaries,
  records,
  setRecords,
  organizationId,
  userId,
  holidays,
  templateSlots,
  scheduleSettings,
}: BulkAbsenceModalProps) {
  const [selectedBeneficiaryId, setSelectedBeneficiaryId] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [reason, setReason] = useState('');
  const [step, setStep] = useState<ModalStep>('input');
  const [isSubmitting, setIsSubmitting] = useState(false);

  // 되돌리기 관련 상태
  const [revertBeneficiaryId, setRevertBeneficiaryId] = useState('');
  const [revertStartDate, setRevertStartDate] = useState('');
  const [revertEndDate, setRevertEndDate] = useState('');
  const [isReverting, setIsReverting] = useState(false);
  const [activeTab, setActiveTab] = useState<'register' | 'revert'>('register');
  const fieldId = useId();
  const { confirm } = useConfirm();

  // 모달이 열릴 때 모든 상태 초기화
  useEffect(() => {
    if (isOpen) {
      setSelectedBeneficiaryId('');
      setStartDate('');
      setEndDate('');
      setReason('');
      setStep('input');
      setRevertBeneficiaryId('');
      setRevertStartDate('');
      setRevertEndDate('');
      setActiveTab('register');
    }
  }, [isOpen]);

  const selectedBeneficiary = beneficiaries.find(b => b.id === selectedBeneficiaryId);

  // 확인 단계: 대상 날짜 계산
  const targetInfo = useMemo(
    () => computeBulkAbsenceTargetInfo(startDate, endDate, holidays, records, selectedBeneficiaryId, scheduleSettings),
    [startDate, endDate, holidays, records, selectedBeneficiaryId, scheduleSettings]
  );

  const handlePresetClick = (preset: string) => {
    setReason(preset);
  };

  const handleSubmit = async () => {
    if (!selectedBeneficiary || !targetInfo || targetInfo.newDates.length === 0) return;

    setIsSubmitting(true);
    try {
      const result = await bulkCreateAbsenceRecords(organizationId, userId, {
        beneficiaryId: selectedBeneficiaryId,
        beneficiaryName: selectedBeneficiary.name,
        startDate,
        endDate,
        reason: reason.trim() || '결석',
        templateSlots,
        holidays,
        scheduleSettings,
      });

      // 로컬 records 갱신 — 실시간 리스너가 곧 최신 데이터를 가져오지만 즉각 반영을 위해
      // 생성된 문서를 그대로(같은 고정 ID·표식으로) 추가한다. 리스너가 같은 ID 로 덮어써 중복되지 않는다.
      const nowIso = new Date().toISOString();
      const newRecords: ActivityRecord[] = [];
      for (const dateStr of result.createdDates) {
        for (const slot of templateSlots) {
          newRecords.push({
            id: bulkAbsenceDocId(selectedBeneficiaryId, dateStr, slot),
            bulkAbsenceBatchId: result.batchId,
            orgId: organizationId,
            beneficiaryId: selectedBeneficiaryId,
            beneficiaryName: selectedBeneficiary.name,
            date: dateStr,
            timeSlot: slot,
            programCategory: '',
            startTime: '',
            endTime: '',
            status: 'hidden',
            supportContent: '',
            paymentApproved: false,
            paymentModified: false,
            createdBy: userId,
            createdAt: nowIso,
            updatedAt: nowIso,
          } as ActivityRecord);
        }
        // absent 레코드
        newRecords.push({
          id: bulkAbsenceDocId(selectedBeneficiaryId, dateStr, '__absent__'),
          bulkAbsenceBatchId: result.batchId,
          orgId: organizationId,
          beneficiaryId: selectedBeneficiaryId,
          beneficiaryName: selectedBeneficiary.name,
          date: dateStr,
          timeSlot: '기타',
          programCategory: '',
          startTime: '',
          endTime: '',
          status: 'absent',
          activityNote: `(결) ${reason.trim() || '결석'}`,
          specialNote: reason.trim() || '결석',
          supportContent: '',
          paymentApproved: false,
          paymentModified: false,
          createdBy: userId,
          createdAt: nowIso,
          updatedAt: nowIso,
        } as ActivityRecord);
      }
      const newIds = new Set(newRecords.map(r => r.id));
      setRecords(prev => [...prev.filter(r => !newIds.has(r.id)), ...newRecords]);

      const msg = result.skippedDates.length > 0
        ? `${result.createdDates.length}일 결석 처리 완료 (${result.skippedDates.length}일은 기존 기록으로 건너뜀)`
        : `${result.createdDates.length}일 결석 처리가 완료되었습니다.`;
      toast.success(msg);
      handleReset();
      onClose();
    } catch (err) {
      logger.error('연속 결석 등록 오류:', err);
      toast.error('결석 등록 중 오류가 발생했습니다.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleRevert = async () => {
    if (!revertBeneficiaryId || !revertStartDate || !revertEndDate) return;

    // 되돌리기도 등록과 같은 기준으로 날짜를 뽑아야 등록된 주말 결석이 남지 않는다.
    const weekdays = listBulkAbsenceTargetDays(revertStartDate, revertEndDate, holidays, scheduleSettings);
    const dateStrings = weekdays.map(d => format(d, 'yyyy-MM-dd'));

    if (dateStrings.length === 0) {
      toast.error('되돌릴 날짜가 없습니다.');
      return;
    }

    setIsReverting(true);
    try {
      // 일괄 등록 표식이 있는 결석·숨김 기록만 지운다. 개별 입력한 결석, 관리자가 숨긴 계획 칸,
      // 표식 도입(2026-11) 전에 일괄 등록된 기록은 남긴다 — 예전에는 기간 안의 것을 모두 지웠다.
      const plan = await planBulkAbsenceRevert(organizationId, revertBeneficiaryId, dateStrings);
      const keptNote = plan.keptUnmarkedCount > 0
        ? `

일괄 등록 표식이 없는 결석·숨김 기록 ${plan.keptUnmarkedCount}건(개별 입력했거나 예전에 등록한 기록)은 남겨 둡니다. 필요하면 활동기록 화면에서 하나씩 지워 주세요.`
        : '';

      if (plan.deleteIds.length === 0) {
        toast.error(plan.keptUnmarkedCount > 0
          ? `되돌릴 일괄 등록 결석이 없습니다. 표식이 없는 결석·숨김 기록 ${plan.keptUnmarkedCount}건은 활동기록 화면에서 하나씩 지워 주세요.`
          : '이 기간에는 되돌릴 일괄 등록 결석이 없습니다.');
        return;
      }

      const ok = await confirm({
        title: '결석 되돌리기',
        message: `일괄 등록한 결석 기록 ${plan.deleteIds.length}건을 삭제합니다. 삭제한 기록은 되살릴 수 없습니다.${keptNote}`,
        confirmText: '삭제',
        confirmColor: 'danger',
      });
      if (!ok) return;

      const deletedCount = await deleteBulkAbsenceRecords(plan.deleteIds);

      // 로컬 records 에서도 지운 문서만 뺀다
      const deletedIds = new Set(plan.deleteIds);
      setRecords(prev => prev.filter(r => !deletedIds.has(r.id)));

      toast.success(plan.keptUnmarkedCount > 0
        ? `${deletedCount}건의 결석 기록이 되돌려졌습니다. (표식 없는 ${plan.keptUnmarkedCount}건은 남김)`
        : `${deletedCount}건의 결석 기록이 되돌려졌습니다.`);
      setRevertBeneficiaryId('');
      setRevertStartDate('');
      setRevertEndDate('');
    } catch (err) {
      logger.error('결석 되돌리기 오류:', err);
      toast.error('되돌리기 중 오류가 발생했습니다.');
    } finally {
      setIsReverting(false);
    }
  };

  const handleReset = () => {
    setSelectedBeneficiaryId('');
    setStartDate('');
    setEndDate('');
    setReason('');
    setStep('input');
  };

  const canProceedToConfirm = selectedBeneficiaryId && startDate && endDate && startDate <= endDate && reason.trim();

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 animate-fade-in">
      <button type="button" aria-label="닫기" className="absolute inset-0 cursor-default" onClick={onClose} />
      <div
        className="relative bg-white dark:bg-surface-800 rounded-2xl shadow-2xl w-full max-w-lg mx-4 max-h-[90vh] overflow-y-auto border border-surface-200 dark:border-surface-700"
      >
        {/* 헤더 */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-surface-200 dark:border-surface-700">
          <h2 className="text-lg font-bold text-surface-900 dark:text-surface-100 flex items-center gap-2">
            <CalendarX2 className="w-5 h-5 text-red-500" />
            연속 결석 등록
          </h2>
          <button
            aria-label="닫기"
            onClick={onClose}
            className="text-surface-400 hover:text-surface-600 dark:hover:text-surface-300 p-1.5 rounded-lg transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* 탭 */}
        <div className="flex border-b border-surface-200 dark:border-surface-700">
          <button
            onClick={() => setActiveTab('register')}
            className={`flex-1 py-2.5 text-sm font-semibold transition-colors ${
              activeTab === 'register'
                ? 'text-primary-600 dark:text-primary-400 border-b-2 border-primary-500'
                : 'text-surface-500 dark:text-surface-400 hover:text-surface-700 dark:hover:text-surface-300'
            }`}
          >
            결석 등록
          </button>
          <button
            onClick={() => setActiveTab('revert')}
            className={`flex-1 py-2.5 text-sm font-semibold transition-colors flex items-center justify-center gap-1.5 ${
              activeTab === 'revert'
                ? 'text-primary-600 dark:text-primary-400 border-b-2 border-primary-500'
                : 'text-surface-500 dark:text-surface-400 hover:text-surface-700 dark:hover:text-surface-300'
            }`}
          >
            <Undo2 className="w-3.5 h-3.5" />
            되돌리기
          </button>
        </div>

        <div className="p-5">
          {activeTab === 'register' ? (
            step === 'input' ? (
              /* === 입력 단계 === */
              <div className="space-y-5">
                {/* 이용인 선택 */}
                <div>
                  <label htmlFor={`${fieldId}-beneficiary`} className="block text-sm font-semibold text-surface-700 dark:text-surface-300 mb-1.5">
                    이용인 선택
                  </label>
                  <select
                    id={`${fieldId}-beneficiary`}
                    value={selectedBeneficiaryId}
                    onChange={e => setSelectedBeneficiaryId(e.target.value)}
                    className="input w-full text-sm py-2.5 px-3 bg-white dark:bg-surface-900 border-surface-300 dark:border-surface-600"
                  >
                    <option value="">이용인을 선택하세요</option>
                    {beneficiaries.map(b => (
                      <option key={b.id} value={b.id}>{b.name}</option>
                    ))}
                  </select>
                </div>

                {/* 기간 선택 */}
                <div>
                  <span id={`${fieldId}-period`} className="block text-sm font-semibold text-surface-700 dark:text-surface-300 mb-1.5">
                    결석 기간
                  </span>
                  <div role="group" aria-labelledby={`${fieldId}-period`} className="flex items-center gap-2">
                    <input
                      type="date"
                      aria-label="시작일"
                      value={startDate}
                      onChange={e => setStartDate(e.target.value)}
                      className="input flex-1 text-sm py-2.5 px-3 bg-white dark:bg-surface-900 border-surface-300 dark:border-surface-600"
                    />
                    <span className="text-surface-400 font-medium shrink-0">~</span>
                    <input
                      type="date"
                      aria-label="종료일"
                      value={endDate}
                      onChange={e => setEndDate(e.target.value)}
                      min={startDate}
                      className="input flex-1 text-sm py-2.5 px-3 bg-white dark:bg-surface-900 border-surface-300 dark:border-surface-600"
                    />
                  </div>
                  {targetInfo && (
                    <p className="mt-1.5 text-xs text-surface-500 dark:text-surface-400">
                      총 {targetInfo.totalDays}일 중 등록 대상 <strong className="text-surface-700 dark:text-surface-200">{targetInfo.allWeekdays.length}</strong>일
                      {targetInfo.weekendCount > 0 && ` (휴무일 ${targetInfo.weekendCount}일 제외)`}
                      {targetInfo.datesWithExisting.length > 0 && (
                        <span className="text-amber-600 dark:text-amber-400">
                          {' '}· 기존 기록 {targetInfo.datesWithExisting.length}일 건너뜀
                        </span>
                      )}
                    </p>
                  )}
                </div>

                {/* 결석 사유 */}
                <div>
                  <label htmlFor={`${fieldId}-reason`} className="block text-sm font-semibold text-surface-700 dark:text-surface-300 mb-1.5">
                    결석 사유
                  </label>
                  <div className="flex flex-wrap gap-2 mb-2">
                    {REASON_PRESETS.map(preset => (
                      <button
                        key={preset}
                        onClick={() => handlePresetClick(preset)}
                        className={`px-3 py-1.5 text-xs font-semibold rounded-lg border transition-all ${
                          reason === preset
                            ? 'bg-primary-50 dark:bg-primary-900/30 text-primary-700 dark:text-primary-300 border-primary-300 dark:border-primary-700'
                            : 'bg-surface-50 dark:bg-surface-700 text-surface-600 dark:text-surface-400 border-surface-200 dark:border-surface-600 hover:bg-surface-100 dark:hover:bg-surface-600'
                        }`}
                      >
                        {preset}
                      </button>
                    ))}
                  </div>
                  <textarea
                    id={`${fieldId}-reason`}
                    value={reason}
                    onChange={e => setReason(e.target.value)}
                    placeholder="결석 사유를 입력하거나 위 버튼을 선택하세요"
                    className="input w-full resize-y min-h-[60px] text-sm leading-relaxed bg-white dark:bg-surface-900 border-surface-300 dark:border-surface-600"
                  />
                </div>

                {/* 다음 단계 버튼 */}
                <div className="flex justify-end gap-2 pt-2">
                  <button onClick={onClose} className="btn btn-outline text-sm px-4 py-2">
                    취소
                  </button>
                  <button
                    onClick={() => setStep('confirm')}
                    disabled={!canProceedToConfirm}
                    className="btn btn-primary text-sm px-4 py-2 disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    다음
                  </button>
                </div>
              </div>
            ) : (
              /* === 확인 단계 === */
              <div className="space-y-4">
                <div className="bg-amber-50 dark:bg-amber-900/10 border border-amber-200 dark:border-amber-800/30 rounded-xl p-4">
                  <h3 className="font-bold text-amber-800 dark:text-amber-300 mb-2 flex items-center gap-1.5">
                    <AlertTriangle className="w-4 h-4" />
                    결석 등록 확인
                  </h3>
                  <div className="text-sm text-amber-700 dark:text-amber-400 space-y-1.5">
                    <p>
                      <strong>{selectedBeneficiary?.name}</strong>님의{' '}
                      <strong>{startDate}</strong>({format(parseISO(startDate), 'E', { locale: ko })})
                      {' ~ '}
                      <strong>{endDate}</strong>({format(parseISO(endDate), 'E', { locale: ko })})
                      {' 중 '}
                    </p>
                    <p>
                      <strong className="text-lg">{targetInfo?.newDates.length || 0}</strong>일을{' '}
                      &apos;<strong>{reason}</strong>&apos;(으)로 결석 처리합니다.
                    </p>
                  </div>
                </div>

                {/* 대상 날짜 목록 */}
                {targetInfo && targetInfo.newDates.length > 0 && (
                  <div className="bg-surface-50 dark:bg-surface-700/30 rounded-lg p-3 max-h-32 overflow-y-auto">
                    <p className="text-xs font-semibold text-surface-500 dark:text-surface-400 mb-1.5">대상 날짜:</p>
                    <div className="flex flex-wrap gap-1.5">
                      {targetInfo.newDates.map(d => (
                        <span key={d} className="inline-flex items-center gap-1 px-2 py-0.5 bg-red-50 dark:bg-red-900/20 text-red-700 dark:text-red-300 rounded text-xs font-medium">
                          <CalendarX2 className="w-3 h-3" />
                          {format(parseISO(d), 'M/d(E)', { locale: ko })}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {/* 건너뛰는 날짜 경고 */}
                {targetInfo && targetInfo.datesWithExisting.length > 0 && (
                  <div className="bg-surface-100 dark:bg-surface-700/50 rounded-lg p-3">
                    <p className="text-xs font-semibold text-surface-500 dark:text-surface-400 mb-1.5 flex items-center gap-1">
                      <AlertTriangle className="w-3.5 h-3.5 text-amber-500" />
                      기존 기록이 있어 건너뛰는 날짜:
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {targetInfo.datesWithExisting.map(d => (
                        <span key={d} className="inline-flex items-center px-2 py-0.5 bg-surface-200 dark:bg-surface-600 text-surface-600 dark:text-surface-300 rounded text-xs font-medium line-through">
                          {format(parseISO(d), 'M/d(E)', { locale: ko })}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {targetInfo && targetInfo.newDates.length === 0 && (
                  <div className="text-center py-4">
                    <p className="text-sm text-surface-500 dark:text-surface-400">
                      등록할 날짜가 없습니다. 모든 날짜에 이미 기록이 있습니다.
                    </p>
                  </div>
                )}

                {/* 액션 버튼 */}
                <div className="flex justify-end gap-2 pt-2">
                  <button onClick={() => setStep('input')} className="btn btn-outline text-sm px-4 py-2">
                    이전
                  </button>
                  <button
                    onClick={handleSubmit}
                    disabled={isSubmitting || !targetInfo || targetInfo.newDates.length === 0}
                    className="btn text-sm px-4 py-2 bg-red-600 hover:bg-red-700 text-white disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-1.5"
                  >
                    {isSubmitting ? (
                      <span className="animate-spin">⏳</span>
                    ) : (
                      <Check className="w-4 h-4" />
                    )}
                    {isSubmitting ? '처리 중...' : '결석 등록'}
                  </button>
                </div>
              </div>
            )
          ) : (
            /* === 되돌리기 탭 === */
            <div className="space-y-5">
              <p className="text-sm text-surface-500 dark:text-surface-400">
                잘못 등록한 연속 결석을 되돌립니다. 이 화면에서 일괄 등록한 결석 기록만 삭제되고,
                개별로 입력한 결석이나 숨긴 계획 칸은 그대로 남습니다. 삭제 전에 건수를 확인합니다.
              </p>

              <div>
                <label htmlFor={`${fieldId}-revert-beneficiary`} className="block text-sm font-semibold text-surface-700 dark:text-surface-300 mb-1.5">
                  이용인 선택
                </label>
                <select
                  id={`${fieldId}-revert-beneficiary`}
                  value={revertBeneficiaryId}
                  onChange={e => setRevertBeneficiaryId(e.target.value)}
                  className="input w-full text-sm py-2.5 px-3 bg-white dark:bg-surface-900 border-surface-300 dark:border-surface-600"
                >
                  <option value="">이용인을 선택하세요</option>
                  {beneficiaries.map(b => (
                    <option key={b.id} value={b.id}>{b.name}</option>
                  ))}
                </select>
              </div>

              <div>
                <span id={`${fieldId}-revert-period`} className="block text-sm font-semibold text-surface-700 dark:text-surface-300 mb-1.5">
                  되돌릴 기간
                </span>
                <div role="group" aria-labelledby={`${fieldId}-revert-period`} className="flex items-center gap-2">
                  <input
                    type="date"
                    aria-label="시작일"
                    value={revertStartDate}
                    onChange={e => setRevertStartDate(e.target.value)}
                    className="input flex-1 text-sm py-2.5 px-3 bg-white dark:bg-surface-900 border-surface-300 dark:border-surface-600"
                  />
                  <span className="text-surface-400 font-medium shrink-0">~</span>
                  <input
                    type="date"
                    aria-label="종료일"
                    value={revertEndDate}
                    onChange={e => setRevertEndDate(e.target.value)}
                    min={revertStartDate}
                    className="input flex-1 text-sm py-2.5 px-3 bg-white dark:bg-surface-900 border-surface-300 dark:border-surface-600"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button onClick={onClose} className="btn btn-outline text-sm px-4 py-2">
                  취소
                </button>
                <button
                  onClick={handleRevert}
                  disabled={isReverting || !revertBeneficiaryId || !revertStartDate || !revertEndDate || revertStartDate > revertEndDate}
                  className="btn text-sm px-4 py-2 bg-amber-600 hover:bg-amber-700 text-white disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-1.5"
                >
                  {isReverting ? (
                    <span className="animate-spin">⏳</span>
                  ) : (
                    <Undo2 className="w-4 h-4" />
                  )}
                  {isReverting ? '되돌리는 중...' : '결석 되돌리기'}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
