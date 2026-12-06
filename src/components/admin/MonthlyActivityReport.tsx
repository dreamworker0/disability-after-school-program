import React, { lazy, Suspense } from 'react';
import { useAuth } from '../../hooks/useAuth';
import { useMonthlyActivityReport } from '../../hooks/useMonthlyActivityReport';

import MonthlyActivityReportHeader from './MonthlyActivity/MonthlyActivityReportHeader';
import MonthlyActivityClientList from './MonthlyActivity/MonthlyActivityClientList';
import MonthlyReportReadinessPanel from './MonthlyActivity/MonthlyReportReadinessPanel';
import { computeReportReadiness } from '../../hooks/monthlyActivityReport/reportReadiness';
import ActivityRecordModal from './ActivityRecordModal';
import ErrorBoundary from '../common/ErrorBoundary';

const MonthlyActivityPrintView = lazy(() => import('./MonthlyActivity/MonthlyActivityPrintView'));

export default function MonthlyActivityReport() {
  const { userData } = useAuth();

  const {
    loading,
    currentMonth,
    setCurrentMonth,
    selectedClient,
    setSelectedClient,
    editingRecordClient,
    setEditingRecordClient,
    editingRecordDate,
    setEditingRecordDate,
    activeClients,
    client,
    assignedStaff,
    assignedStaffName,
    discrepancies,
    reportData,
    // dependencies for modal
    classMatchings,
    plans,
    records,
    setRecords,
    beneficiaries,
    employees,
    organization,
    dailyPlanTemplatesData,
    monthlyActivities,
    vouchers
  } = useMonthlyActivityReport(userData?.organizationId ?? undefined);

  const [selectedGroup, setSelectedGroup] = React.useState<string>('all');
  const [selectedTemplate, setSelectedTemplate] = React.useState<string>('all');

  const availableGroups = React.useMemo(() => {
    return Array.from(new Set(classMatchings.map(m => m.group))).filter(Boolean).sort();
  }, [classMatchings]);

  const availableTemplates = React.useMemo(() => {
    return dailyPlanTemplatesData ? dailyPlanTemplatesData.map(t => ({ id: t.id, name: t.label })) : [];
  }, [dailyPlanTemplatesData]);

  // 출력 점검: 기록지가 비거나 누락되는 구조적 원인(반편성/담당/계획)을 사전 탐지 (순수 함수)
  const readiness = React.useMemo(
    () => computeReportReadiness({ beneficiaries, classMatchings, records, employees, plans, activeClients }),
    [beneficiaries, classMatchings, records, employees, activeClients, plans]
  );

  const displayClients = React.useMemo(() => {
    return activeClients.filter(client => {
      if (selectedGroup !== 'all') {
        const matching = classMatchings.find(m => m.beneficiaryId === client.id);
        if (matching?.group !== selectedGroup) return false;
      }
      if (selectedTemplate !== 'all') {
        const clientActivity = monthlyActivities?.find(m => m.beneficiaryId === client.id);
        const clientTemplateId = clientActivity?.dailyPlanTemplateId || 'default';
        if (clientTemplateId !== selectedTemplate) return false;
      }
      return true;
    });
  }, [activeClients, classMatchings, selectedGroup, selectedTemplate, monthlyActivities]);

  let currentTemplate = organization?.dailyPlanTemplate;

  const editingClientActivity = editingRecordClient
    ? monthlyActivities?.find(m => m.beneficiaryId === editingRecordClient)
    : undefined;

  if (editingClientActivity?.dailyPlanTemplateId) {
    const customTemplate = dailyPlanTemplatesData?.find(t => t.id === editingClientActivity.dailyPlanTemplateId);
    if (customTemplate && customTemplate.slots) {
      currentTemplate = customTemplate.slots;
    }
  }

  const editingClientMatching = editingRecordClient 
    ? classMatchings.find(m => m.beneficiaryId === editingRecordClient) 
    : undefined;

  const currentClientIndex = editingRecordClient ? displayClients.findIndex(c => c.id === editingRecordClient) : -1;
  const hasPrevClient = currentClientIndex > 0;
  const hasNextClient = currentClientIndex !== -1 && currentClientIndex < displayClients.length - 1;

  const handleNavigatePrevClient = () => {
    if (hasPrevClient) {
      const prevClient = displayClients[currentClientIndex - 1];
      setEditingRecordClient(prevClient.id);
      const issueDates = discrepancies[prevClient.id]?.issueDates || [];
      setEditingRecordDate(issueDates.length > 0 ? issueDates[0] : `${currentMonth}-01`);
    }
  };

  const handleNavigateNextClient = () => {
    if (hasNextClient) {
      const nextClient = displayClients[currentClientIndex + 1];
      setEditingRecordClient(nextClient.id);
      const issueDates = discrepancies[nextClient.id]?.issueDates || [];
      setEditingRecordDate(issueDates.length > 0 ? issueDates[0] : `${currentMonth}-01`);
    }
  };

  return (
    <div className="space-y-6 print:space-y-0 print:m-0 print:p-0">
      <MonthlyActivityReportHeader
        month={currentMonth}
        onMonthChange={setCurrentMonth}
        activeClients={displayClients}
        selectedClient={selectedClient}
        setSelectedClient={setSelectedClient}
        groups={availableGroups}
        selectedGroup={selectedGroup}
        setSelectedGroup={setSelectedGroup}
        templates={availableTemplates}
        selectedTemplate={selectedTemplate}
        setSelectedTemplate={setSelectedTemplate}
      />

      {loading ? (
        <div className="print:hidden flex items-center justify-center py-20"><div className="w-8 h-8 spinner" /></div>
      ) : (
        <>
        <MonthlyReportReadinessPanel
          unassignedWithRecords={readiness.unassignedWithRecords}
          unassignedActive={readiness.unassignedActive}
          noStaffClients={readiness.noStaffClients}
          noPlanWithRecords={readiness.noPlanWithRecords}
        />
        <ErrorBoundary fallback={<div className="bg-white dark:bg-surface-900 border border-surface-200 dark:border-surface-800 rounded-xl p-8 text-center text-red-500 dark:text-red-400 print:hidden">클라이언트 리스트를 불러오는 중 문제가 발생했습니다.</div>}>
          <div className="print:hidden bg-white dark:bg-surface-900 border border-surface-200 dark:border-surface-800 rounded-xl p-3 sm:p-8">
            <div className="flex flex-col xl:flex-row gap-6 items-start">
              
              <MonthlyActivityClientList 
                activeClients={displayClients}
                discrepancies={discrepancies}
                onSelectClient={(id) => setSelectedClient(id)}
                onEditRecord={(clientId, date) => {
                  setEditingRecordClient(clientId);
                  setEditingRecordDate(date);
                }}
              />

              <div className="w-full xl:w-[380px] shrink-0 sticky top-6">
                <ActivityRecordModal
                  isOpen={!!(editingRecordClient && editingRecordDate)}
                  onClose={() => {
                    setEditingRecordClient(null);
                    setEditingRecordDate(null);
                  }}
                  selectedDate={editingRecordDate || ''}
                  selectedClient={editingRecordClient || ''}
                  clientGroup={editingClientMatching?.group || ''}
                  issueDates={discrepancies[editingRecordClient || '']?.issueDates || []}
                  onNavigateDate={(date) => setEditingRecordDate(date)}
                  onNavigatePrevClient={handleNavigatePrevClient}
                  onNavigateNextClient={handleNavigateNextClient}
                  hasPrevClient={hasPrevClient}
                  hasNextClient={hasNextClient}
                  plans={plans}
                  records={records}
                  setRecords={setRecords}
                  beneficiaries={beneficiaries}
                  employees={employees}
                  organizationId={userData?.organizationId || ''}
                  userId={userData?.id || ''}
                  dailyPlanTemplate={currentTemplate}
                  vouchers={vouchers}
                />
              </div>
            </div>
            
            {activeClients.length === 0 && (
              <div className="text-center py-10 text-surface-500">
                선택한 월에 매칭된 이용자가 없습니다.
              </div>
            )}
          </div>
        </ErrorBoundary>
        </>
      )}

      {/* Modal Preview */}
      {selectedClient && client && (
        <ErrorBoundary fallback={<div className="p-8 text-center text-red-500 dark:text-red-400">활동 기록지 뷰어 로드 중 문제가 발생했습니다. (PDF/Excel 파싱 오류일 수 있습니다)</div>}>
          <Suspense fallback={<div className="p-8 text-center text-surface-500 dark:text-surface-400">활동 기록지 뷰어 로드 중...</div>}>
            <MonthlyActivityPrintView
              client={client}
              assignedStaff={assignedStaff}
              assignedStaffName={assignedStaffName}
              currentMonth={currentMonth}
              reportData={reportData}
              onClose={() => setSelectedClient('')}
              userName={userData?.name}
              organizationName={organization?.name}
              sealImageDataUrl={organization?.sealImageDataUrl}
            />
          </Suspense>
        </ErrorBoundary>
      )}
    </div>
  );
}
