import { lazy, Suspense, useState } from 'react';
import { Calendar as CalendarIcon, Edit2, FileSpreadsheet, FileText, Loader2 } from 'lucide-react';
import { useActivityPlanManager } from '../../hooks/useActivityPlanManager';
import ActivityPlanCalendar from './ActivityPlan/ActivityPlanCalendar';
import ErrorBoundary from '../common/ErrorBoundary';

const ActivityPlanDirectInputModal = lazy(() => import('./ActivityPlanDirectInputModal'));
const ActivityPlanBulkUploadModal = lazy(() => import('./ActivityPlan/ActivityPlanBulkUploadModal'));
const ActivityPlanNewProgramModal = lazy(() => import('./ActivityPlan/ActivityPlanNewProgramModal'));
const ActivityPlanGroupModal = lazy(() => import('./ActivityPlan/ActivityPlanGroupModal'));

const ActivityPlanCommonInputModal = lazy(() => import('./ActivityPlan/ActivityPlanCommonInputModal'));
const ActivityPlanPrintWrapper = lazy(() => import('./MonthlyActivity/ActivityPlanPrintWrapper'));

export default function ActivityPlanManager() {
  const state = useActivityPlanManager();
  const [showPlanPrint, setShowPlanPrint] = useState(false);

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 relative">
        <div className="sm:w-1/3">
          <h1 className="text-2xl font-bold text-surface-900 dark:text-surface-50 flex items-center gap-2">
            <CalendarIcon className="w-6 h-6 text-primary-500" />
            활동계획 관리
          </h1>
          <p className="text-sm text-surface-500 dark:text-surface-400 mt-1">소속 직원들의 모든 활동 일정을 조회하고 관리합니다.</p>
        </div>
        
        <div className="flex flex-wrap gap-2 w-full sm:w-auto">
          <button
            onClick={() => setShowPlanPrint(true)}
            className="btn btn-outline flex-1 sm:flex-none shadow-sm whitespace-nowrap"
          >
            <FileText className="w-4 h-4 mr-2" />
            활동계획지
          </button>
          <button
            onClick={() => state.setIsCommonModalOpen(true)}
            className="btn btn-outline flex-1 sm:flex-none shadow-sm whitespace-nowrap"
          >
            <CalendarIcon className="w-4 h-4 mr-2" />
            공통 일정 입력
          </button>
          <button
            onClick={() => state.setIsDirectInputModalOpen(true)}
            className="btn btn-outline flex-1 sm:flex-none shadow-sm whitespace-nowrap"
          >
            <Edit2 className="w-4 h-4 mr-2" />
            일괄 입력
          </button>
          <button
            onClick={() => state.setIsBulkModalOpen(true)}
            className="btn btn-primary flex-1 sm:flex-none shadow-sm whitespace-nowrap"
          >
            <FileSpreadsheet className="w-4 h-4 mr-2" />
            일괄 업로드
          </button>
        </div>
      </div>

      {/* 메인 영역 (좌측 달력 묶음 + 우측 패널) */}
      <div className="flex flex-col xl:flex-row gap-6">
        {/* 좌측 영역 (필터 제어바 + 달력 그리드) */}
        <div className="flex-1 flex flex-col gap-4 min-w-0">
          <ActivityPlanCalendar
            currentMonth={state.currentMonth}
            setCurrentMonth={state.setCurrentMonth}
            viewType={state.viewType as 'month' | 'week'}
            setViewType={state.setViewType}
            filterTypes={state.filterTypes}
            toggleFilter={state.toggleFilter}
            displayDays={state.displayDays}
            orgSettings={state.orgSettings}
            loading={state.loading}
            holidays={state.holidays}
            allGroups={state.allGroups}
            getPlansForDay={state.getPlansForDay}
            classMatchings={state.classMatchings}
            REQUIRED_SLOTS={state.REQUIRED_SLOTS}
            dailyPlanTemplatesData={state.dailyPlanTemplatesData}
            beneficiaries={state.beneficiaries}
            handleGroupClick={state.handleGroupClick}
            handleEditPlan={state.handleEditPlan}
            handleDeletePlan={state.handleDeletePlan}
            getStaffName={state.getStaffName}
            beneficiaryActivities={state.beneficiaryActivities}
          />
        </div>

        {/* Right Side Panel */}
        <div className="w-full xl:w-[360px] lg:w-[320px] shrink-0 sticky top-24">
          <ErrorBoundary fallback={<div className="glass-card p-12 text-center text-red-500 dark:text-red-400">상세 패널을 불러오지 못했습니다.</div>}>
            <Suspense fallback={
              <div className="glass-card p-12 flex flex-col items-center justify-center text-center h-full min-h-[300px] border-dashed border-2 border-surface-200 dark:border-surface-700 bg-surface-50/50 dark:bg-surface-900/20">
                <Loader2 className="w-8 h-8 animate-spin text-primary-500 mb-4" />
                <p className="text-surface-500 dark:text-surface-400 text-sm">기능을 불러오는 중입니다...</p>
              </div>
            }>
              <ActivityPlanGroupModal
                isOpen={state.isGroupModalOpen}
                onClose={() => state.setIsGroupModalOpen(false)}
                selectedGroupModal={state.selectedGroupModal}
                isGroupEditing={state.isGroupEditing}
                setIsGroupEditing={state.setIsGroupEditing}
                groupFormData={state.groupFormData}
                setGroupFormData={state.setGroupFormData}
                groupCustomSlots={state.groupCustomSlots}
                setGroupCustomSlots={state.setGroupCustomSlots}
                classMatchings={state.classMatchings}
                beneficiaries={state.beneficiaries}
                dailyPlanTemplatesData={state.dailyPlanTemplatesData}
                handleGroupSubmit={state.handleGroupSubmit}
                handleGroupClear={state.handleGroupClear}
                programObjects={state.programObjects}
                beneficiaryActivities={state.beneficiaryActivities}
              />

            </Suspense>
            {!state.isGroupModalOpen && !state.isModalOpen && (
              <div className="glass-card p-12 flex flex-col items-center justify-center text-center h-full min-h-[300px] border-dashed border-2 border-surface-200 dark:border-surface-700 bg-surface-50/50 dark:bg-surface-900/20">
                <div className="w-16 h-16 rounded-full bg-surface-100 dark:bg-surface-800 flex items-center justify-center mb-4">
                  <CalendarIcon className="w-8 h-8 text-surface-400 dark:text-surface-500" />
                </div>
                <h3 className="text-lg font-bold text-surface-900 dark:text-surface-100 mb-1">일정 상세 정보</h3>
                <p className="text-surface-500 dark:text-surface-400 text-sm max-w-[200px]">
                  왼쪽 달력에서 반별 일정을 선택하면<br/>상세 정보가 표시됩니다.
                </p>
              </div>
            )}
          </ErrorBoundary>
        </div>
      </div>

      {/* Direct Input Modal */}
      <Suspense fallback={null}>
        <ActivityPlanDirectInputModal
          isOpen={state.isDirectInputModalOpen}
          onClose={() => state.setIsDirectInputModalOpen(false)}
          allGroups={state.allGroups}
          programs={state.programs}
          holidays={state.holidays}
          organizationId={state.userData?.organizationId || ''}
          userId={state.userData?.id || ''}
          onSuccess={state.fetchData}
          existingPlans={state.plans}
          currentMonth={state.currentMonth}
          defaultExcludeWeekends={state.orgSettings.excludeWeekends}
          defaultExcludeHolidays={state.orgSettings.excludeHolidays}
          allTemplates={state.dailyPlanTemplatesData}
          beneficiaries={state.beneficiaries}
          classMatchings={state.classMatchings}
          beneficiaryActivities={state.beneficiaryActivities}
        />
      </Suspense>

      {/* Excel Bulk Upload Modal */}
      <Suspense fallback={null}>
        <ActivityPlanBulkUploadModal
          isOpen={state.isBulkModalOpen}
          onClose={() => state.setIsBulkModalOpen(false)}
          onSuccess={state.fetchData}
          allGroups={state.allGroups}
          programs={state.programs}
          orgSettings={state.orgSettings}
          holidays={state.holidays}
          REQUIRED_SLOTS={state.REQUIRED_SLOTS}
          plans={state.plans}
          classMatchings={state.classMatchings}
          beneficiaryActivities={state.beneficiaryActivities}
          dailyPlanTemplatesData={state.dailyPlanTemplatesData}
        />
      </Suspense>

      {/* Common Activity Plan Input Modal */}
      <Suspense fallback={null}>
        <ActivityPlanCommonInputModal
          isOpen={state.isCommonModalOpen}
          onClose={() => state.setIsCommonModalOpen(false)}
          onSubmit={state.handleCommonInputSubmit}
          fallbackSlots={state.REQUIRED_SLOTS}
          templates={state.dailyPlanTemplatesData}
          programs={state.programs}
        />
      </Suspense>

      {/* 새 프로그램 분류 지정 모달 */}
      <Suspense fallback={null}>
        <ActivityPlanNewProgramModal
          isOpen={state.newProgramModalOpen}
          onClose={() => state.setNewProgramModalOpen(false)}
          pendingNewPrograms={state.pendingNewPrograms}
          setPendingNewPrograms={state.setPendingNewPrograms}
          submitCallback={state.submitCallback}
          setSubmitCallback={state.setSubmitCallback}
          onSuccess={state.fetchData}
        />
      </Suspense>

        <datalist id="program-suggestions">
          {state.programs.map((p: string) => <option key={p} value={p} />)}
        </datalist>

      {/* 활동계획지 미리보기 */}
      <Suspense fallback={null}>
        <ActivityPlanPrintWrapper
          isOpen={showPlanPrint}
          onClose={() => setShowPlanPrint(false)}
          initialMonth={state.currentMonth}
        />
      </Suspense>
    </div>
  );
}
