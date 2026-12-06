import { useState } from 'react';
import { useMonthlyDataFetch } from './monthlyActivityReport/useMonthlyDataFetch';
import { useMonthlyCalculations } from './monthlyActivityReport/useMonthlyCalculations';

// Export these for backwards compatibility if anyone imports them from here
export { calculateDurationHours, DEFAULT_TEMPLATE } from './monthlyActivityReport/utils';

export function useMonthlyActivityReport(organizationId?: string) {
  // currentMonth = 데이터가 로드된 기준 월. 달력 피커에서 월을 고르면 즉시 적용(페칭)된다.
  // ◀/▶ 연속 이동 UI가 없으므로 중간 월 낭비 페칭 문제는 발생하지 않는다.
  const [currentMonth, setCurrentMonth] = useState(new Date());
  const [selectedClient, setSelectedClient] = useState('');
  
  const [editingRecordClient, setEditingRecordClient] = useState<string | null>(null);
  const [editingRecordDate, setEditingRecordDate] = useState<string | null>(null);
  
  const {
    plans,
    records,
    setRecords,
    beneficiaries,
    classMatchings,
    programs,
    employees,
    holidays,
    organization,
    dailyPlanTemplatesData,
    monthlyActivities,
    cityHoursSettings,
    scheduleSettings,
    vouchers,
    loading,
    refetch
  } = useMonthlyDataFetch(organizationId, currentMonth);

  const {
    activeClients,
    client,
    assignedStaff,
    assignedStaffName,
    discrepancies,
    reportData
  } = useMonthlyCalculations({
    currentMonth,
    selectedClient,
    plans,
    records,
    beneficiaries,
    classMatchings,
    programs,
    employees,
    holidays,
    organization,
    dailyPlanTemplatesData,
    monthlyActivities,
    cityHoursSettings,
    scheduleSettings,
    vouchers
  });

  return {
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
    vouchers,
    refetch
  };
}
