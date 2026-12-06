import { useState } from 'react';
import useEmployeeManager from '../../hooks/useEmployeeManager';
import { useAuth } from '../../hooks/useAuth';
import { SkeletonList, SkeletonBox } from '../common/Skeleton';
import { Users, Building2, Plus } from 'lucide-react';
import EmployeePreRegisterModal from './Employee/EmployeePreRegisterModal';
import DepartmentManagerModal from './Employee/DepartmentManagerModal';
import StaffHandoverModal from './Employee/StaffHandoverModal';
import EmployeeDetailPanel from './Employee/EmployeeDetailPanel';
import EmployeeList from './Employee/EmployeeList';
import ErrorBoundary from '../common/ErrorBoundary';
import { getAppOrigin } from '../../lib/serviceUrl';

function EmployeeManager() {
    const {
        organization, loading,
        showAddForm, setShowAddForm,
        newEmployee, setNewEmployee,
        copiedType, regenerating,
        editingId, setEditingId, editForm, setEditForm,
        searchQuery, setSearchQuery,
        filteredUnifiedList, stats,
        handleAddEmployee, handleCopyInviteCode, handleRegenerateCode,
        handleEditEmployee, handleSaveEdit, handleDeleteEmployee, handleChangeRole,
        handleDeletePreRegistered, handleRestoreEmployee,
        handleAddDepartment, handleDeleteDepartment, handleEditDepartment,
        handoverStaff, handoverMatchings, handoverSaving,
        handoverCandidates, handoverAllStaffs,
        closeHandover, handleHandoverSave,
    } = useEmployeeManager();
    const { userData } = useAuth();
    const selfUid = userData?.id;
    const [selectedEmployeeId, setSelectedEmployeeId] = useState<string | null>(null);

    // 즉석 부서 추가 모달 상태
    const [showDeptModal, setShowDeptModal] = useState(false);

    const selectedEmployee = filteredUnifiedList.find(m => m.id === selectedEmployeeId);

    if (loading) {
        return (
            <div className="w-full mx-auto animate-fade-in">
                <SkeletonBox className="h-7 w-28 mb-1" />
                <SkeletonBox className="h-4 w-40 mb-6" />
                <SkeletonList count={4} />
            </div>
        );
    }

    return (
        <div className="w-full mx-auto animate-fade-in">
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 relative mb-6">
                <div>
                    <h1 className="text-2xl font-bold text-surface-900 dark:text-surface-50 flex items-center gap-2">
                        <Users className="w-6 h-6 text-primary-500" />
                        직원 관리
                    </h1>
                    <p className="text-sm text-surface-500 dark:text-surface-400 mt-1">
                        총 {stats.total}명
                        {stats.active > 0 && <> · 활성 {stats.active}명</>}
                        {stats.pending > 0 && <> · <span className="text-amber-600 dark:text-amber-400">가입 대기 {stats.pending}명</span></>}
                        {stats.disabled > 0 && <> · <span className="text-red-500 dark:text-red-400">비활성 {stats.disabled}명</span></>}
                    </p>
                </div>
                <div className="flex gap-2 w-full sm:w-auto">
                    <button onClick={() => setShowDeptModal(true)} className="btn btn-outline w-full sm:w-auto shadow-sm">
                        <Building2 className="w-4 h-4 mr-2" />
                        부서팀 관리
                    </button>
                    <button onClick={() => setShowAddForm(true)} className="btn btn-primary w-full sm:w-auto shadow-sm">
                        <Plus className="w-4 h-4 mr-2" />
                        직원 사전 등록
                    </button>
                </div>
            </div>

            {/* 초대 링크 섹션 */}
            <div className="glass-card p-4 mb-4">
                <div className="flex flex-col gap-2">
                    <div className="flex items-center justify-between">
                        <h3 className="text-sm font-semibold text-surface-600 dark:text-surface-400">직원 초대</h3>
                        <button onClick={handleRegenerateCode} disabled={regenerating} className="btn-ghost btn-sm text-surface-400 hover:text-amber-600" title="초대 코드 재발급">
                            <svg className={`w-4 h-4 ${regenerating ? 'animate-spin' : ''}`} fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor">
                                <path strokeLinecap="round" strokeLinejoin="round" d="M16.023 9.348h4.992v-.001M2.985 19.644v-4.992m0 0h4.992m-4.993 0 3.181 3.183a8.25 8.25 0 0 0 13.803-3.7M4.031 9.865a8.25 8.25 0 0 1 13.803-3.7l3.181 3.182" />
                            </svg>
                        </button>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 mt-1">
                        {/* 초대 링크 */}
                        <div className="sm:col-span-2 bg-surface-50 dark:bg-surface-800/50 rounded-lg border border-surface-200 dark:border-surface-700/50 px-3 py-2 flex flex-col justify-center relative group overflow-hidden">
                            <div className="flex items-center justify-between mb-1">
                                <span className="text-[11px] font-semibold text-surface-500">초대 링크</span>
                                <button onClick={() => handleCopyInviteCode('link')} className={`text-xs flex items-center gap-1 transition-colors ${copiedType === 'link' ? 'text-accent-600 dark:text-accent-400 font-medium' : 'text-surface-500 hover:text-surface-700 dark:text-surface-400 dark:hover:text-surface-200'}`}>
                                    {copiedType === 'link' ? (
                                        <>
                                            <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" d="m4.5 12.75 6 6 9-13.5" /></svg>
                                            복사됨
                                        </>
                                    ) : (
                                        <>
                                            <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" d="M13.19 8.688a4.5 4.5 0 0 1 1.242 7.244l-4.5 4.5a4.5 4.5 0 0 1-6.364-6.364l1.757-1.757m13.35-.622 1.757-1.757a4.5 4.5 0 0 0-6.364-6.364l-4.5 4.5a4.5 4.5 0 0 0 1.242 7.244" /></svg>
                                            링크 복사
                                        </>
                                    )}
                                </button>
                            </div>
                            <div className="font-mono text-sm text-surface-700 dark:text-surface-300 break-all select-all pr-2">
                                {getAppOrigin()}?code={organization?.inviteCode || '------'}
                            </div>
                        </div>

                        {/* 초대 코드 */}
                        <div className="bg-surface-50 dark:bg-surface-800/50 rounded-lg border border-surface-200 dark:border-surface-700/50 px-3 py-2 flex flex-col justify-center">
                            <div className="flex items-center justify-between mb-1">
                                <span className="text-[11px] font-semibold text-surface-500">기관 코드</span>
                                <button onClick={() => handleCopyInviteCode('code')} className={`text-[11px] flex items-center gap-1 transition-colors ${copiedType === 'code' ? 'text-accent-600 dark:text-accent-400 font-medium' : 'text-surface-500 hover:text-surface-700 dark:text-surface-400 dark:hover:text-surface-200'}`}>
                                    {copiedType === 'code' ? (
                                        <>
                                            <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" d="m4.5 12.75 6 6 9-13.5" /></svg>
                                            복사됨
                                        </>
                                    ) : (
                                        <>
                                            <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" d="M15.75 17.25v3.375c0 .621-.504 1.125-1.125 1.125h-9.75a1.125 1.125 0 0 1-1.125-1.125V7.875c0-.621.504-1.125 1.125-1.125H6.75a9.06 9.06 0 0 1 1.5.124m7.5 10.376h3.375c.621 0 1.125-.504 1.125-1.125V11.25c0-4.46-3.243-8.161-7.5-8.876a9.06 9.06 0 0 0-1.5-.124H9.375c-.621 0-1.125.504-1.125 1.125v3.5m7.5 10.375H9.375a1.125 1.125 0 0 1-1.125-1.125v-9.25m12 6.625v-1.875a3.375 3.375 0 0 0-3.375-3.375h-1.5a1.125 1.125 0 0 1-1.125-1.125v-1.5a3.375 3.375 0 0 0-3.375-3.375H9.75" /></svg>
                                            코드 복사
                                        </>
                                    )}
                                </button>
                            </div>
                            <div className="font-mono text-lg font-bold text-primary-600 dark:text-primary-400 select-all">
                                {organization?.inviteCode || '------'}
                            </div>
                        </div>
                    </div>
                    <p className="text-xs text-surface-400 mt-1">이 링크 또는 기관 코드를 소속 직원에게 공유해 주세요. 직원 가입 시 자동으로 연결됩니다.</p>
                </div>
            </div>

            <EmployeePreRegisterModal
                show={showAddForm}
                onClose={() => setShowAddForm(false)}
                newEmployee={newEmployee}
                setNewEmployee={setNewEmployee}
                onSubmit={handleAddEmployee}
            />

            <div className="flex flex-col lg:flex-row gap-6 items-start">
                <EmployeeList
                    stats={stats}
                    searchQuery={searchQuery}
                    setSearchQuery={setSearchQuery}
                    filteredUnifiedList={filteredUnifiedList}
                    selfUid={selfUid}
                    selectedEmployeeId={selectedEmployeeId}
                    setSelectedEmployeeId={setSelectedEmployeeId}
                    handleChangeRole={handleChangeRole}
                    handleEditEmployee={handleEditEmployee}
                    handleDeleteEmployee={handleDeleteEmployee}
                    handleDeletePreRegistered={handleDeletePreRegistered}
                    handleRestoreEmployee={handleRestoreEmployee}
                />
                
                <EmployeeDetailPanel
                    selectedEmployee={selectedEmployee}
                    selfUid={selfUid}
                    editingId={editingId}
                    setEditingId={setEditingId}
                    editForm={editForm}
                    setEditForm={setEditForm}
                    onSave={handleSaveEdit}
                    onClose={() => setSelectedEmployeeId(null)}
                    organization={organization}
                    onOpenDeptModal={() => setShowDeptModal(true)}
                    onEditClick={handleEditEmployee}
                />
            </div>

            <DepartmentManagerModal
                show={showDeptModal}
                onClose={() => setShowDeptModal(false)}
                departments={organization?.departments}
                onAdd={handleAddDepartment}
                onEdit={handleEditDepartment}
                onDelete={handleDeleteDepartment}
            />

            <StaffHandoverModal
                key={handoverStaff?.id}
                show={!!handoverStaff}
                onClose={closeHandover}
                resignedStaff={handoverStaff}
                matchings={handoverMatchings}
                allStaffs={handoverAllStaffs}
                assignableStaffs={handoverCandidates}
                onSave={handleHandoverSave}
                saving={handoverSaving}
            />
        </div>
    );
}


export default function EmployeeManagerWrapped() {
  return (
    <ErrorBoundary>
      <EmployeeManager />
    </ErrorBoundary>
  );
}
