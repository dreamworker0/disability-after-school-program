import React, { useEffect, useState } from 'react';
import { useMonthlyActivityReport } from '../../../hooks/useMonthlyActivityReport';
import { useAuth } from '../../../hooks/useAuth';
import MonthlyActivityPlanPrintView from './MonthlyActivityPlanPrintView';
import { ChevronDown, Loader2, X } from 'lucide-react';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  initialMonth: Date;
}

export default function ActivityPlanPrintWrapper({ isOpen, onClose, initialMonth }: Props) {
  const { userData } = useAuth();
  const [selectedClientId, setSelectedClientId] = useState('');

  const {
    loading,
    activeClients,
    client,
    assignedStaff,
    reportData,
    setCurrentMonth,
    setSelectedClient,
    organization,
  } = useMonthlyActivityReport(userData?.organizationId ?? undefined);

  // 초기 월 동기화
  useEffect(() => {
    if (isOpen) {
      setCurrentMonth(initialMonth);
      setSelectedClientId('');
      setSelectedClient('');
    }
  }, [isOpen, initialMonth, setCurrentMonth, setSelectedClient]);

  // 이용자 선택 시 reportData 계산 트리거
  useEffect(() => {
    setSelectedClient(selectedClientId);
  }, [selectedClientId, setSelectedClient]);

  if (!isOpen) return null;

  // 이용자 미선택 상태 — 선택 UI
  if (!selectedClientId || !client) {
    return (
      <div className="fixed inset-0 z-[100] flex items-center justify-center bg-surface-900/80 backdrop-blur-sm">
        <div className="bg-white dark:bg-surface-800 rounded-2xl shadow-2xl p-8 w-full max-w-md mx-4 animate-fade-in">
          <div className="flex items-center justify-between mb-6">
            <h2 className="text-xl font-bold text-surface-900 dark:text-surface-100">활동계획지 미리보기</h2>
            <button
              onClick={onClose}
              className="p-2 hover:bg-surface-100 dark:hover:bg-surface-700 rounded-full transition-colors"
            >
              <X className="w-5 h-5 text-surface-500" />
            </button>
          </div>

          {loading ? (
            <div className="flex flex-col items-center py-12">
              <Loader2 className="w-8 h-8 animate-spin text-primary-500 mb-4" />
              <p className="text-surface-500 dark:text-surface-400 text-sm">이용자 목록을 불러오는 중...</p>
            </div>
          ) : (
            <>
              <p className="text-sm text-surface-500 dark:text-surface-400 mb-4">
                활동계획지를 출력할 이용자를 선택하세요.
              </p>
              <div className="relative mb-6">
                <select
                  value={selectedClientId}
                  onChange={(e) => setSelectedClientId(e.target.value)}
                  className="w-full px-4 py-3 bg-surface-50 dark:bg-surface-900 border border-surface-200 dark:border-surface-700 rounded-xl text-surface-900 dark:text-surface-100 appearance-none cursor-pointer focus:ring-2 focus:ring-primary-500 focus:border-primary-500 transition-all"
                >
                  <option value="">이용자를 선택하세요</option>
                  {activeClients.map(c => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
                <ChevronDown className="w-5 h-5 text-surface-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              </div>
              {activeClients.length === 0 && (
                <p className="text-center text-surface-400 text-sm py-4">
                  해당 월에 매칭된 이용자가 없습니다.
                </p>
              )}
            </>
          )}
        </div>
      </div>
    );
  }

  // 이용자 선택됨 — PrintView 표시
  return (
    <MonthlyActivityPlanPrintView
      client={client}
      assignedStaff={assignedStaff}
      currentMonth={initialMonth}
      reportData={reportData}
      onClose={() => {
        setSelectedClientId('');
        setSelectedClient('');
        onClose();
      }}
      userName={userData?.name}
      organizationName={organization?.name}
      sealImageDataUrl={organization?.sealImageDataUrl}
    />
  );
}
