 
import { lazy, Suspense, useState } from 'react';
import { getSlotsForDate } from '../../types/dailyPlanTemplate';
import { FileSpreadsheet, RefreshCw, CalendarX2, Upload } from 'lucide-react';
import { useActivityRecordManager } from '../../hooks/useActivityRecordManager';
import ActivityRecordCalendar from './ActivityRecord/ActivityRecordCalendar';
import { StaffRecordPopover } from './ActivityRecord/StaffRecordPopover';
import type { StaffPopoverInfo } from './ActivityCalendarCell';
import ErrorBoundary from '../common/ErrorBoundary';

// ActivityRecordModal is heavy, apply lazy loading
const ActivityRecordModal = lazy(() => import('./ActivityRecordModal'));
const ActivityRecordCommonProgramModal = lazy(() => import('./ActivityRecord/ActivityRecordCommonProgramModal'));
const BulkAbsenceModal = lazy(() => import('./BulkAbsenceModal'));
const ActivityRecordBulkUploadModal = lazy(() => import('./ActivityRecord/ActivityRecordBulkUploadModal'));
// 활동계획 화면과 공유하는 '새로운 프로그램 분류 지정' 모달 (분류표 미등록 프로그램 처리)
const ActivityPlanNewProgramModal = lazy(() => import('./ActivityPlan/ActivityPlanNewProgramModal'));

function ActivityRecordManager() {
  const managerState = useActivityRecordManager();
  const [isBulkAbsenceOpen, setIsBulkAbsenceOpen] = useState(false);
  const [isBulkUploadOpen, setIsBulkUploadOpen] = useState(false);

  return (
    <div className="space-y-6 animate-fade-in relative">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 relative">
        <div className="sm:w-1/3">
          <h1 className="text-2xl font-bold text-surface-900 dark:text-surface-50 flex items-center gap-2">
            <FileSpreadsheet className="w-6 h-6 text-primary-500" />
            활동기록 관리
          </h1>
          <p className="text-sm text-surface-500 dark:text-surface-400 mt-1">
            활동기록을 조회하고 관리합니다. 빈 날짜를 클릭해 이용자를 추가하세요.
          </p>
        </div>
        <div className="flex flex-wrap gap-2 w-full sm:w-auto">
          <button
            onClick={() => setIsBulkAbsenceOpen(true)}
            className="btn btn-outline flex-1 sm:flex-none shadow-sm whitespace-nowrap text-red-600 border-red-200 hover:bg-red-50 dark:text-red-400 dark:border-red-800/50 dark:hover:bg-red-900/20"
          >
            <CalendarX2 className="w-4 h-4" />
            연속 결석 등록
          </button>
          <button
            onClick={() => managerState.setIsCommonProgramModalOpen(true)}
            className="btn btn-outline flex-1 sm:flex-none shadow-sm whitespace-nowrap"
          >
            <RefreshCw className="w-4 h-4" />
            공통 프로그램 변경
          </button>
          <button
            onClick={() => setIsBulkUploadOpen(true)}
            className="btn btn-primary flex-1 sm:flex-none shadow-sm whitespace-nowrap"
          >
            <Upload className="w-4 h-4" />
            실제기록 일괄 업로드
          </button>
        </div>
      </div>

      <div className="flex flex-col xl:flex-row gap-6">
        <div className="flex-1 flex flex-col gap-4 min-w-0">
          <ActivityRecordCalendar {...managerState} />
        </div>

        <div className="w-full xl:w-[360px] lg:w-[320px] shrink-0 sticky top-24">
          <Suspense fallback={
            <div className="h-[600px] flex items-center justify-center border border-surface-200 dark:border-surface-700 rounded-2xl bg-white dark:bg-surface-800">
              <span className="animate-spin text-primary-500 text-2xl">⏳</span>
            </div>
          }>
            {(() => {
              let currentTemplate = managerState.orgSettings.dailyPlanTemplate;
              
              const monthlyActivity = managerState.monthlyActivities?.find(a => a.beneficiaryId === managerState.selectedClient);

              if (monthlyActivity?.dailyPlanTemplateId) {
                const customTemplate = managerState.dailyPlanTemplatesData?.find(t => t.id === monthlyActivity.dailyPlanTemplateId);
                if (customTemplate) {
                  currentTemplate = getSlotsForDate(customTemplate, managerState.selectedDate || new Date());
                }
              }

              return (
                <ActivityRecordModal 
                  isOpen={managerState.isModalOpen}
                  onClose={() => managerState.setIsModalOpen(false)}
                  selectedDate={managerState.selectedDate}
                  selectedClient={managerState.selectedClient}
                  clientGroup={managerState.getUserGroup(managerState.selectedClient) || ''}
                  plans={managerState.plans}
                  records={managerState.records}
                  setRecords={managerState.setRecords}
                  beneficiaries={managerState.beneficiaries}
                  employees={managerState.employees}
                  organizationId={managerState.userData?.organizationId || ''}
                  userId={managerState.userData?.id || ''}
                  dailyPlanTemplate={currentTemplate}
                />
              );
            })()}
          </Suspense>
        </div>
      </div>

      {/* 이용자 선택 팝오버 */}
      {managerState.popoverDate && managerState.popoverAnchor && (
        <div
          ref={managerState.popoverRef}
          style={{ top: managerState.popoverAnchor.top, left: managerState.popoverAnchor.left }}
          className="fixed z-50 bg-white dark:bg-surface-800 border border-surface-200 dark:border-surface-700 rounded-xl shadow-xl p-3 w-56 animate-fade-in"
        >
          <div className="text-xs font-bold text-surface-500 dark:text-surface-400 mb-2 px-1">
            📅 {managerState.popoverDate} — 이용자 선택
          </div>
          <div className="mb-2">
            <input
              type="text"
              placeholder="이름 검색..."
              value={managerState.searchTerm}
              onChange={(e) => managerState.setSearchTerm(e.target.value)}
              className="w-full text-sm py-1.5 px-3 rounded-lg border border-surface-200 dark:border-surface-700 bg-surface-50 dark:bg-surface-900 focus:outline-none focus:ring-1 focus:ring-primary-500 transition-colors"
              autoFocus
            />
          </div>
          <div className="max-h-56 overflow-y-auto space-y-0.5">
            {managerState.activeClients.length === 0 ? (
              <p className="text-xs text-surface-400 px-1 py-2">이번 달 매칭된 이용자가 없습니다.</p>
            ) : (
              managerState.activeClients
                .filter(ben => ben.name.toLowerCase().includes(managerState.searchTerm.toLowerCase()))
                .map(ben => {
                  const dayRecords = managerState.recordsByDate[managerState.popoverDate!] || [];
                  const hasRecord = dayRecords.some(r => r.status !== 'hidden');
                  return (
                  <button
                    key={ben.id}
                    onClick={() => managerState.openModal(managerState.popoverDate!, ben.id)}
                    className={`w-full text-left text-sm px-3 py-1.5 rounded-lg transition-colors flex items-center justify-between gap-2
                      ${hasRecord
                        ? 'bg-primary-50 dark:bg-primary-900/20 text-primary-700 dark:text-primary-300 font-semibold'
                        : 'hover:bg-surface-100 dark:hover:bg-surface-700 text-surface-700 dark:text-surface-300'
                      }`}
                  >
                    <span>{ben.name}</span>
                    {hasRecord && <span className="text-[10px] bg-primary-100 dark:bg-primary-800/40 text-primary-600 dark:text-primary-300 px-1.5 py-0.5 rounded-full">기록있음</span>}
                  </button>
                );
              })
            )}
          </div>
          <button
            onClick={() => managerState.setPopoverDate(null)}
            className="mt-2 w-full text-xs text-surface-400 hover:text-surface-600 dark:hover:text-surface-300 py-1 transition-colors"
          >
            닫기
          </button>
        </div>
      )}

      {/* 공통 프로그램 변경 모달 */}
      <Suspense fallback={null}>
        <ActivityRecordCommonProgramModal
          isOpen={managerState.isCommonProgramModalOpen}
          onClose={() => managerState.setIsCommonProgramModalOpen(false)}
          onSubmit={managerState.handleCommonProgramSubmit}
          groups={managerState.commonProgramGroups}
          getPreview={managerState.getCommonProgramInsertPreview}
          dateBounds={managerState.commonProgramDateBounds}
          programs={managerState.programNames}
        />
      </Suspense>

      {/* 새로운 프로그램 분류 지정 모달 — 공통 프로그램 변경 시 분류표에 없는 프로그램 처리 */}
      <Suspense fallback={null}>
        <ActivityPlanNewProgramModal
          isOpen={managerState.newProgramModalOpen}
          onClose={() => managerState.setNewProgramModalOpen(false)}
          pendingNewPrograms={managerState.pendingNewPrograms}
          setPendingNewPrograms={managerState.setPendingNewPrograms}
          submitCallback={managerState.submitCallback}
          setSubmitCallback={managerState.setSubmitCallback}
          onSuccess={managerState.handleNewProgramSuccess}
        />
      </Suspense>

      {/* 연속 결석 등록 모달 */}
      <Suspense fallback={null}>
        <BulkAbsenceModal
          isOpen={isBulkAbsenceOpen}
          onClose={() => setIsBulkAbsenceOpen(false)}
          beneficiaries={managerState.activeClients}
          records={managerState.records}
          setRecords={managerState.setRecords}
          organizationId={managerState.userData?.organizationId || ''}
          userId={managerState.userData?.id || ''}
          holidays={managerState.holidays}
          templateSlots={managerState.dynamicSlots}
          scheduleSettings={managerState.scheduleSettings}
        />
      </Suspense>

      {/* 실제기록 일괄 업로드 모달 */}
      <Suspense fallback={null}>
        <ActivityRecordBulkUploadModal
          isOpen={isBulkUploadOpen}
          onClose={() => setIsBulkUploadOpen(false)}
          onSuccess={managerState.fetchData}
          organizationId={managerState.userData?.organizationId || ''}
          userId={managerState.userData?.id || ''}
        />
      </Suspense>

      {/* 직원 기록 팝오버 (상세 정보 스타일) */}
      {managerState.staffPopover && (() => {
        const popClient = managerState.beneficiaries.find(b => b.id === managerState.staffPopover!.clientId);
        const staffRecordsForPopover = managerState.records.filter(
          r =>
            r.date === managerState.staffPopover!.dateStr &&
            r.beneficiaryId === managerState.staffPopover!.clientId &&
            r.status !== 'hidden' &&
            (r.status !== 'completed' || !r.timeSlot)
        );
        return (
          <StaffRecordPopover
            anchor={managerState.staffPopover.anchor}
            clientName={popClient?.name || ''}
            date={managerState.staffPopover.dateStr}
            records={staffRecordsForPopover}
            employees={managerState.employees}
            onClose={() => managerState.setStaffPopover(null)}
            onToggleConfirm={managerState.handlePopoverToggleConfirm}
            maxRight={(managerState.staffPopover as StaffPopoverInfo & { maxRight?: number }).maxRight}
          />
        );
      })()}
    </div>
  );
}


export default function ActivityRecordManagerWrapped() {
  return (
    <ErrorBoundary>
      <ActivityRecordManager />
    </ErrorBoundary>
  );
}
