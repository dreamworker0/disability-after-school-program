import { lazy, Suspense } from 'react';
import { format, parseISO } from 'date-fns';
import { ko } from 'date-fns/locale';
import { X, Edit2, AlertCircle, CheckCircle2, ChevronLeft, ChevronRight, CreditCard, Scale } from 'lucide-react';
import type { ActivityPlan } from '../../types/activityPlan';
import type { ActivityRecord } from '../../types/activityRecord';
import type { Beneficiary } from '../../types/beneficiary';
import type { User as AppUser } from '../../types/user';
import type { VoucherPayment } from '../../types/voucherPayment';
import ErrorBoundary from '../common/ErrorBoundary';
import { resolveVoucherServiceDate } from '../../utils/voucherParserUtils';
import { computeVoucherComparisonHours } from '../../hooks/monthlyActivityReport/monthlyReportCalculations';

import { ActivityRecordReadOnly } from './ActivityRecord/ActivityRecordReadOnly';
import { ActivityRecordEditable } from './ActivityRecord/ActivityRecordEditable';
import { computeActivityRecordMinutes } from './ActivityRecord/activityRecordTotals';
import { useActivityRecordModal } from '../../hooks/useActivityRecordModal';

// 활동계획 화면과 공유하는 '새로운 프로그램 분류 지정' 모달 (분류표 미등록 프로그램 처리)
const ActivityPlanNewProgramModal = lazy(() => import('./ActivityPlan/ActivityPlanNewProgramModal'));

interface ActivityRecordModalProps {
  isOpen: boolean;
  onClose: () => void;
  selectedDate: string;
  selectedClient: string;
  clientGroup: string;
  plans: ActivityPlan[];
  records: ActivityRecord[];
  setRecords: React.Dispatch<React.SetStateAction<ActivityRecord[]>>;
  beneficiaries: Beneficiary[];
  employees: AppUser[];
  organizationId: string;
  userId: string;
  dailyPlanTemplate?: { id: string; name: string; startTime: string; endTime: string; }[];
  issueDates?: string[];
  onNavigateDate?: (date: string) => void;
  onNavigatePrevClient?: () => void;
  onNavigateNextClient?: () => void;
  hasPrevClient?: boolean;
  hasNextClient?: boolean;
  /** 바우처 결제 내역 (패널 하단 결제일자/시작시각 표시용) */
  vouchers?: VoucherPayment[];
}

export default function ActivityRecordModal(props: ActivityRecordModalProps) {
  const { isOpen, onClose, selectedDate, selectedClient, clientGroup, plans, records, beneficiaries, employees, issueDates, onNavigateDate, onNavigatePrevClient, onNavigateNextClient, hasPrevClient, hasNextClient, vouchers = [] } = props;
  const modalState = useActivityRecordModal(props);

  if (!isOpen) {
    return (
      <div className="glass-card p-12 flex flex-col items-center justify-center text-center h-[calc(100vh-8rem)] min-h-[400px] border-dashed border-2 border-surface-200 dark:border-surface-700 bg-surface-50/50 dark:bg-surface-900/20">
        <div className="w-16 h-16 rounded-full bg-surface-100 dark:bg-surface-800 flex items-center justify-center mb-4">
          <Edit2 className="w-8 h-8 text-surface-400 dark:text-surface-500" />
        </div>
        <h3 className="text-lg font-bold text-surface-900 dark:text-surface-100 mb-1">일정 기록 정보</h3>
        <p className="text-surface-500 dark:text-surface-400 text-sm max-w-[250px]">
          왼쪽 달력에서 날짜나 일정을 선택하면<br/>상세 정보가 표시됩니다.
        </p>
      </div>
    );
  }

  const getDayOfWeek = (dateStr: string) => {
    try {
      return format(parseISO(dateStr), 'E', { locale: ko });
    } catch {
      return '';
    }
  };

  const formatMinutes = (m: number) => {
    const h = Math.floor(m / 60);
    const rem = m % 60;
    return `${h > 0 ? h + '시간 ' : ''}${rem > 0 ? rem + '분' : ''}`.trim() || '0분';
  };

  /** 바우처 P열 시작시각에서 HH:mm 추출 */
  const extractVoucherTime = (raw: string) => {
    const m = raw.match(/(\d{2}:\d{2})/);
    return m ? m[1] : raw;
  };

  // 통합 비교 박스용 합계 — 활동 기록 시간(표시 기준)과 바우처 결제 시간(검수 net 기준)을 한 영역에서 대조한다.
  const selectedClientName = beneficiaries?.find(b => b.id === selectedClient)?.name;
  const dayVouchers = (vouchers ?? []).filter(v => {
    const serviceDate = resolveVoucherServiceDate(v.startTime, v.approvedAt);
    return serviceDate === selectedDate
      && (!selectedClientName || v.beneficiaryName === selectedClientName);
  });
  const activityMins = computeActivityRecordMinutes({
    dynamicSlots: modalState.dynamicSlots,
    hiddenSlots: modalState.hiddenSlots,
    records,
    plans,
    selectedDate,
    selectedClient,
    clientGroup,
    getSlotDefaultTime: modalState.getSlotDefaultTime,
  });
  // 활동기록 대조용 결제 시간 — 검수(computeDiscrepancies)·월 합계와 같은 규칙(취소 행은 제외만).
  const voucherNetMins = Math.round(computeVoucherComparisonHours(dayVouchers) * 60);
  const diffMins = activityMins - voucherNetMins;
  // 검수의 30초(1/120시간 ≈ 0.5분) 허용오차와 동등 — 비십진 분수 누적 오차를 일치로 흡수.
  const isTimeMatch = Math.abs(diffMins) <= 0.5;

  return (
    <ErrorBoundary
      fallback={(error, resetError) => (
        <div className="glass-card p-8 flex flex-col items-center justify-center text-center h-[calc(100vh-8rem)] min-h-[400px]">
          <div className="w-16 h-16 rounded-full bg-red-50 dark:bg-red-900/20 flex items-center justify-center mb-4">
            <AlertCircle className="w-8 h-8 text-red-500" />
          </div>
          <h3 className="text-lg font-bold text-surface-900 dark:text-surface-100 mb-2">기록 정보를 불러오는 중 오류가 발생했습니다.</h3>
          <p className="text-surface-500 dark:text-surface-400 text-sm mb-6 max-w-sm">{error.message}</p>
          <div className="flex gap-2">
            <button onClick={resetError} className="btn btn-primary px-4 py-2 text-sm">다시 시도</button>
            <button onClick={onClose} className="btn px-4 py-2 text-sm bg-surface-100 text-surface-700 hover:bg-surface-200">닫기</button>
          </div>
        </div>
      )}
    >
      <div className="glass-card p-4 sm:p-5 border-t-4 border-t-primary-500 animate-fade-in shadow-glass-lg flex flex-col max-h-[calc(100vh-3rem)] relative">
        <button
          aria-label="닫기"
          onClick={onClose}
          className="absolute top-4 right-4 sm:top-5 sm:right-5 text-surface-400 hover:text-surface-600 bg-surface-50 hover:bg-surface-100 dark:bg-surface-800 dark:hover:bg-surface-700 p-1.5 rounded-lg transition-colors shrink-0 z-10"
        >
          <X className="w-5 h-5" />
        </button>
        {/* 상단 고정 헤더: 제목 및 날짜/바우처 정보 */}
        <div className="flex flex-col gap-3 mb-4 shrink-0">
          <div className={`flex justify-between items-center w-full gap-2 pr-10 sm:pr-12`}>
            <h2 className="text-lg font-bold text-surface-900 dark:text-surface-100 flex items-center gap-2 whitespace-nowrap">
              <Edit2 className="w-5 h-5 text-primary-500 shrink-0" />
              <span>활동 기록 정보</span>
            </h2>
            <div className="flex items-center gap-2 shrink-0">
              {!modalState.isRecordEditing && (
                <button
                  onClick={() => modalState.setIsRecordEditing(true)}
                  className="btn btn-primary text-xs px-3 py-1.5 whitespace-nowrap shrink-0"
                >
                  수정
                </button>
              )}
            </div>
          </div>

          <div className="flex flex-col gap-2.5">
            <div className="flex flex-wrap items-center gap-2 text-sm text-surface-500 dark:text-surface-400">
              <div className="flex items-center bg-surface-100 dark:bg-surface-800 rounded-lg border border-surface-200 dark:border-surface-700/50 p-0.5">
                <button 
                  onClick={onNavigatePrevClient} 
                  disabled={!hasPrevClient} 
                  title="이전 이용자" 
                  className="p-1 shrink-0 text-surface-500 hover:text-surface-900 dark:hover:text-surface-100 disabled:opacity-30 transition-colors"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <span className="shrink-0 font-medium text-surface-700 dark:text-surface-300 px-2">{modalState.selectedClientName}님</span>
                <button 
                  onClick={onNavigateNextClient} 
                  disabled={!hasNextClient} 
                  title="다음 이용자" 
                  className="p-1 shrink-0 text-surface-500 hover:text-surface-900 dark:hover:text-surface-100 disabled:opacity-30 transition-colors"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
              <span className="shrink-0 font-medium text-surface-700 dark:text-surface-300">의 {selectedDate}({getDayOfWeek(selectedDate)})</span>
            </div>

            {issueDates && issueDates.length > 0 && (
              <div className="flex items-center bg-surface-100 dark:bg-surface-800 rounded-lg border border-surface-200 dark:border-surface-700/50 p-0.5 w-fit max-w-full overflow-hidden">
                <button
                  onClick={() => {
                    const idx = issueDates.indexOf(selectedDate);
                    if (idx > 0) {
                      onNavigateDate?.(issueDates[idx - 1]);
                    } else if (idx === -1) {
                      const prevDate = [...issueDates].reverse().find(d => d < selectedDate);
                      if (prevDate) onNavigateDate?.(prevDate);
                    }
                  }}
                  disabled={
                    !issueDates.length ||
                    (issueDates.indexOf(selectedDate) <= 0 && !issueDates.some(d => d < selectedDate))
                  }
                  className="p-1 shrink-0 text-surface-500 hover:text-surface-900 dark:hover:text-surface-100 disabled:opacity-30 transition-colors"
                  title="이전 오류 건으로 이동"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <span className="text-xs font-semibold px-3 text-surface-600 dark:text-surface-300 truncate whitespace-nowrap">
                  {issueDates.indexOf(selectedDate) !== -1
                    ? `${issueDates.indexOf(selectedDate) + 1} / ${issueDates.length}`
                    : (issueDates.length > 0 ? `수정 완료` : `모두 완료`)}
                </span>
                <button
                  onClick={() => {
                    const idx = issueDates.indexOf(selectedDate);
                    if (idx !== -1 && idx < issueDates.length - 1) {
                      onNavigateDate?.(issueDates[idx + 1]);
                    } else if (idx === -1) {
                      const nextDate = issueDates.find(d => d > selectedDate);
                      if (nextDate) onNavigateDate?.(nextDate);
                    }
                  }}
                  disabled={
                    !issueDates.length ||
                    (issueDates.indexOf(selectedDate) !== -1
                      ? issueDates.indexOf(selectedDate) >= issueDates.length - 1
                      : !issueDates.some(d => d > selectedDate))
                  }
                  className="p-1 shrink-0 text-surface-500 hover:text-surface-900 dark:hover:text-surface-100 disabled:opacity-30 transition-colors"
                  title="다음 오류 건으로 이동"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            )}
          </div>
        </div>

        {/* 활동 기록 정보 스크롤 영역 */}
        <div className="flex-1 overflow-y-auto custom-scrollbar pr-2 sm:pr-4">
          {!modalState.isRecordEditing ? (
            <ActivityRecordReadOnly
              dynamicSlots={modalState.dynamicSlots}
              hiddenSlots={modalState.hiddenSlots}
              records={records}
              plans={plans}
              selectedDate={selectedDate}
              selectedClient={selectedClient}
              clientGroup={clientGroup}
              getSlotDefaultTime={modalState.getSlotDefaultTime}
            />
          ) : (
            <ActivityRecordEditable
              dynamicSlots={modalState.dynamicSlots}
              hiddenSlots={modalState.hiddenSlots}
              records={records}
              plans={plans}
              selectedDate={selectedDate}
              selectedClient={selectedClient}
              clientGroup={clientGroup}
              getSlotDefaultTime={modalState.getSlotDefaultTime}
              programs={modalState.programs}
              editingSlot={modalState.editingSlot}
              setEditingSlot={modalState.setEditingSlot}
              handleAddOrUpdate={modalState.handleAddOrUpdate}
              handleSlotDelete={modalState.handleSlotDelete}
              handleSlotRestore={modalState.handleSlotRestore}
              handleSubstituteStaffChange={modalState.handleSubstituteStaffChange}
              employees={employees}
              onAddCustomSlot={modalState.handleAddCustomSlot}
            />
          )}

          {/* 바우처 결제 내역 — 해당 날짜의 P열(시작시각) 기준 매칭 결제 목록 */}
          {dayVouchers.length > 0 && (
            <div className="mt-6 pt-4 border-t border-surface-200 dark:border-surface-700">
              <h4 className="text-sm font-bold text-indigo-800 dark:text-indigo-400 mb-3 flex items-center gap-1.5">
                <CreditCard className="w-4 h-4" /> 바우처 결제 내역 ({dayVouchers.length}건)
              </h4>
              <div className="space-y-2">
                {dayVouchers.map((v, i) => {
                  const mins = Math.abs(v.totalMinutes || (v.usedHours ?? 0) * 60);
                  const h = Math.floor(mins / 60);
                  const rem = mins % 60;
                  const durationStr = `${h > 0 ? h + '시간 ' : ''}${rem > 0 ? rem + '분' : ''}`.trim() || '0분';
                  const isCancelled = v.paymentType === '승인취소' || v.paymentType === '매입취소';
                  const isRetro = v.paymentType === '소급결제';
                  return (
                    <div
                      key={i}
                      className={`flex items-center gap-3 px-3 py-2 rounded-lg border text-sm ${
                        isCancelled
                          ? 'bg-red-50 dark:bg-red-900/10 border-red-200 dark:border-red-800/30 text-red-700 dark:text-red-400'
                          : isRetro
                          ? 'bg-amber-50 dark:bg-amber-900/10 border-amber-200 dark:border-amber-800/30 text-amber-800 dark:text-amber-300'
                          : 'bg-indigo-50 dark:bg-indigo-900/10 border-indigo-200 dark:border-indigo-800/30 text-indigo-800 dark:text-indigo-300'
                      }`}
                    >
                      <span className="font-bold tabular-nums shrink-0">{extractVoucherTime(v.startTime)}</span>
                      <span className="flex-1 min-w-0 truncate">{v.beneficiaryName} · {durationStr}</span>
                      <span className={`shrink-0 text-xs px-1.5 py-0.5 rounded font-medium ${
                        isCancelled ? 'bg-red-100 dark:bg-red-900/30 text-red-700 dark:text-red-400'
                        : isRetro ? 'bg-amber-100 dark:bg-amber-900/30 text-amber-700 dark:text-amber-300'
                        : 'bg-indigo-100 dark:bg-indigo-900/30 text-indigo-700 dark:text-indigo-300'
                      }`}>{v.paymentType || '정상'}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* 활동 시간 ↔ 바우처 결제 비교 — 활동 기록 시간 합계와 바우처 결제 시간(net)을 한 영역에서 대조 */}
          {(dayVouchers.length > 0 || activityMins > 0) && (
            <div className="mt-6 pt-4 border-t border-surface-200 dark:border-surface-700">
              <h4 className="text-sm font-bold text-teal-700 dark:text-teal-400 mb-3 flex items-center gap-1.5">
                <Scale className="w-4 h-4" /> 활동 시간 ↔ 바우처 결제 비교
              </h4>
              {dayVouchers.length > 0 ? (
                <div className="rounded-xl border border-surface-200 dark:border-surface-700 overflow-hidden divide-y divide-surface-100 dark:divide-surface-700/50">
                  <div className="flex items-center justify-between px-4 py-2.5 text-sm bg-surface-50/70 dark:bg-surface-800/40">
                    <span className="text-surface-600 dark:text-surface-300">활동 기록 시간</span>
                    <span className="font-semibold tabular-nums text-surface-900 dark:text-surface-100">{formatMinutes(activityMins)}</span>
                  </div>
                  <div className="flex items-center justify-between px-4 py-2.5 text-sm bg-surface-50/70 dark:bg-surface-800/40">
                    <span className="text-surface-600 dark:text-surface-300">바우처 결제 시간</span>
                    <span className="font-semibold tabular-nums text-surface-900 dark:text-surface-100">{formatMinutes(Math.max(0, voucherNetMins))}</span>
                  </div>
                  <div className={`flex items-center justify-between px-4 py-3 ${
                    isTimeMatch
                      ? 'bg-emerald-50 dark:bg-emerald-900/20'
                      : 'bg-red-50 dark:bg-red-900/20'
                  }`}>
                    <span className={`text-sm font-bold flex items-center gap-1.5 ${
                      isTimeMatch ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-700 dark:text-red-400'
                    }`}>
                      {isTimeMatch ? <CheckCircle2 className="w-4 h-4" /> : <AlertCircle className="w-4 h-4" />}
                      {isTimeMatch ? '시간 일치' : '시간 차이'}
                    </span>
                    <span className={`text-sm font-bold tabular-nums ${
                      isTimeMatch ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-700 dark:text-red-400'
                    }`}>
                      {isTimeMatch
                        ? '0분'
                        : `${formatMinutes(Math.abs(diffMins))} ${diffMins > 0 ? '(활동 많음)' : '(결제 많음)'}`}
                    </span>
                  </div>
                </div>
              ) : (
                <div className="rounded-xl border border-surface-200 dark:border-surface-700 flex items-center justify-between px-4 py-2.5 text-sm bg-surface-50/70 dark:bg-surface-800/40">
                  <span className="text-surface-600 dark:text-surface-300">활동 기록 시간</span>
                  <span className="font-semibold tabular-nums text-surface-900 dark:text-surface-100">{formatMinutes(activityMins)}</span>
                </div>
              )}
            </div>
          )}
        </div>
        
        <div className="pt-6 mt-4 border-t border-surface-200 dark:border-surface-700 flex justify-end gap-3 shrink-0">
          {!modalState.isRecordEditing ? (
            <button onClick={onClose} className="btn btn-primary">
              닫기
            </button>
          ) : (
            <>
              <button onClick={() => modalState.setIsRecordEditing(false)} className="btn btn-outline">
                취소
              </button>
              <button
                onClick={modalState.handleSaveAll}
                className="btn btn-primary"
              >
                저장 및 닫기
              </button>
            </>
          )}
        </div>

        {/* 새로운 프로그램 분류 지정 모달 — 분류표에 없는 프로그램으로 활동내용을 수정할 때 표시 */}
        <Suspense fallback={null}>
          <ActivityPlanNewProgramModal
            isOpen={modalState.newProgramModalOpen}
            onClose={() => modalState.setNewProgramModalOpen(false)}
            pendingNewPrograms={modalState.pendingNewPrograms}
            setPendingNewPrograms={modalState.setPendingNewPrograms}
            submitCallback={modalState.submitCallback}
            setSubmitCallback={modalState.setSubmitCallback}
            onSuccess={modalState.handleNewProgramSuccess}
          />
        </Suspense>
      </div>
    </ErrorBoundary>
  );
}
