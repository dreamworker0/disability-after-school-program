/**
 * AdminDashboard — 관리자 대시보드 (장애청소년방과후활동 도메인)
 */
import { useAuth } from '../../hooks/useAuth';
import { SkeletonStatCard } from '../common/Skeleton';
import AdminOnboardingWizard from './AdminOnboardingWizard';
import AdminWorkflowGuide from './AdminWorkflowGuide';
import ActivityRecordModal from './ActivityRecordModal';
import ErrorBoundary from '../common/ErrorBoundary';
import { useAdminDashboardData } from '../../hooks/useAdminDashboardData';
import PendingRecordsList from './Dashboard/PendingRecordsList';
import AttendanceMonitor from './Dashboard/AttendanceMonitor';

export default function AdminDashboard() {
    const { userData } = useAuth();
    const {
        stats,
        loading,
        pendingRecords,
        todayRecords,
        beneficiaries,
        showOnboarding,
        inviteCode,
        selectedRecordId,
        specialRecords,
        confirmedAbsentRecords,
        absentBeneficiaries,
        isPast10AM,
        statCards,
        setSelectedRecordId,
        setShowOnboarding,
        handleCloseModal,
        setTodayRecords,
    } = useAdminDashboardData(userData);

    return (
        <div className="w-full mx-auto animate-fade-in">
            {showOnboarding && (
                <AdminOnboardingWizard
                    inviteCode={inviteCode}
                    organizationId={userData?.organizationId}
                    onDismiss={() => setShowOnboarding(false)}
                />
            )}
            <AdminWorkflowGuide
                organizationId={userData?.organizationId}
                beneficiaryCount={beneficiaries.length}
                hidden={showOnboarding}
            />
            <h1 className="text-2xl font-bold text-surface-900 dark:text-surface-100 mb-6">대시보드</h1>
            
            {/* 1. Summary Cards */}
            <ErrorBoundary fallback={<div className="glass-card p-6 text-center text-red-500 dark:text-red-400">통계 요약을 불러오지 못했습니다.</div>}>
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-8">
                    {loading
                        ? Array.from({ length: 4 }).map((_, i) => <SkeletonStatCard key={i} />)
                        : statCards.map((stat) => (
                            <div key={stat.label} className="glass-card p-4">
                                <div className="flex items-center justify-between gap-2">
                                    <div className="min-w-0">
                                        <p className="text-xs text-surface-500 dark:text-surface-400 mb-1">{stat.label}</p>
                                        <p className="text-xl font-bold text-surface-900 dark:text-surface-100">{stat.value}</p>
                                    </div>
                                    <div className={`w-10 h-10 rounded-xl flex items-center justify-center text-lg flex-shrink-0 ${stat.color}`}>
                                        {stat.icon}
                                    </div>
                                </div>
                            </div>
                        ))}
                </div>
            </ErrorBoundary>

            {/* 2. Action Items: 검토 대기 중인 활동 기록 */}
            <ErrorBoundary fallback={<div className="glass-card p-6 text-center text-red-500 dark:text-red-400">승인 대기 기록을 불러오지 못했습니다.</div>}>
                <PendingRecordsList
                    pendingRecords={pendingRecords}
                    pendingCount={stats.pendingCount}
                    onSelectRecord={setSelectedRecordId}
                />
            </ErrorBoundary>

            {/* 3. Monitoring: 출결 및 특이사항 */}
            <ErrorBoundary fallback={<div className="glass-card p-6 text-center text-red-500 dark:text-red-400">모니터링 정보를 불러오지 못했습니다.</div>}>
                <AttendanceMonitor
                    confirmedAbsentRecords={confirmedAbsentRecords}
                    absentBeneficiaries={absentBeneficiaries}
                    isPast10AM={isPast10AM}
                    specialRecords={specialRecords}
                />
            </ErrorBoundary>

            {/* 승인 모달 연동 */}
            {selectedRecordId && (() => {
                const targetRecord = pendingRecords.find(r => r.id === selectedRecordId) || todayRecords.find(r => r.id === selectedRecordId);
                return (
                    <ActivityRecordModal
                        isOpen={!!selectedRecordId}
                        onClose={handleCloseModal}
                        selectedDate={targetRecord?.date || ''}
                        selectedClient={targetRecord?.beneficiaryId || ''}
                        clientGroup={''}
                        plans={[]}
                        records={todayRecords}
                        setRecords={setTodayRecords}
                        beneficiaries={beneficiaries}
                        employees={[]} // 대시보드에서는 직원 목록 필요시 추가 로드
                        organizationId={userData?.organizationId || ''}
                        userId={userData?.id || ''}
                    />
                );
            })()}
        </div>
    );
}
