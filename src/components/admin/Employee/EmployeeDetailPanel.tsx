import { useId } from 'react';
import type { UnifiedMember } from '../../../hooks/useEmployeeManager';
import type { Organization } from '../../../types/organization';
import type { User, UserRole } from '../../../types/user';

export interface EditFormType {
    name: string;
    email: string;
    position: string;
    department: string;
    providerId: string;
    role?: UserRole;
    status?: 'active' | 'on_leave' | 'resigned' | 'disabled' | 'pending';
    leaveReason?: string;
}

interface EmployeeDetailPanelProps {
    selectedEmployee: UnifiedMember | undefined;
    selfUid: string | undefined;
    editingId: string | null;
    setEditingId: (id: string | null) => void;
    editForm: EditFormType;
    setEditForm: (form: EditFormType) => void;
    onSave: (id: string) => void;
    onClose: () => void;
    organization: Organization | null;
    onOpenDeptModal: () => void;
    onEditClick: (emp: User) => void;
}

export default function EmployeeDetailPanel({
    selectedEmployee,
    selfUid,
    editingId,
    setEditingId,
    editForm,
    setEditForm,
    onSave,
    onClose,
    organization,
    onOpenDeptModal,
    onEditClick,
}: EmployeeDetailPanelProps) {
    const fieldId = useId();

    if (!selectedEmployee) {
        return (
            <div className="w-full lg:w-[440px] flex-shrink-0 sticky top-24">
                <div className="glass-card p-8 flex flex-col items-center justify-center text-center h-[400px] border-dashed border-2 border-surface-200 dark:border-surface-700 bg-surface-50/50 dark:bg-surface-800/30">
                    <div className="w-16 h-16 bg-white dark:bg-surface-800 rounded-full flex items-center justify-center shadow-sm mb-4">
                        <svg className="w-8 h-8 text-surface-300 dark:text-surface-600" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" d="M15 19.128a9.38 9.38 0 0 0 2.625.372 9.337 9.337 0 0 0 4.121-.952 4.125 4.125 0 0 0-7.533-2.493M15 19.128v-.003c0-1.113-.285-2.16-.786-3.07M15 19.128v.106A12.318 12.318 0 0 1 8.624 21c-2.331 0-4.512-.645-6.374-1.766l-.001-.109a6.375 6.375 0 0 1 11.964-3.07M12 6.375a3.375 3.375 0 1 1-6.75 0 3.375 3.375 0 0 1 6.75 0Zm8.25 2.25a2.625 2.625 0 1 1-5.25 0 2.625 2.625 0 0 1 5.25 0Z" />
                        </svg>
                    </div>
                    <p className="text-surface-600 dark:text-surface-300 font-medium text-lg">직원 상세 정보</p>
                    <p className="text-surface-400 dark:text-surface-500 text-sm mt-2">왼쪽 목록에서 직원을 선택하면<br />상세 정보가 표시됩니다</p>
                </div>
            </div>
        );
    }

    return (
        <div className="w-full lg:w-[440px] flex-shrink-0 sticky top-24">
            <div className="glass-card p-6 border-t-4 border-t-primary-500 animate-fade-in shadow-glass-lg">
                <div className="flex justify-between items-start mb-6">
                    <h3 className="text-lg font-bold text-surface-900 dark:text-surface-100">직원 상세 정보</h3>
                    <div className="flex items-center gap-2">
                        {selectedEmployee.memberStatus === 'active' && editingId !== selectedEmployee.id && (
                            <button onClick={() => onEditClick(selectedEmployee.original)} className="text-surface-400 hover:text-primary-600 transition-colors bg-surface-50 hover:bg-surface-100 dark:bg-surface-800 dark:hover:bg-surface-700 p-1.5 rounded-lg" title="정보 수정">
                                <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor">
                                    <path strokeLinecap="round" strokeLinejoin="round" d="m16.862 4.487 1.687-1.688a1.875 1.875 0 1 1 2.652 2.652L10.582 16.07a4.5 4.5 0 0 1-1.897 1.13L6 18l.8-2.685a4.5 4.5 0 0 1 1.13-1.897l8.932-8.931Z" />
                                </svg>
                            </button>
                        )}
                        <button onClick={onClose} className="text-surface-400 hover:text-surface-600 transition-colors bg-surface-50 hover:bg-surface-100 dark:bg-surface-800 dark:hover:bg-surface-700 p-1.5 rounded-lg" title="닫기">
                            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor">
                                <path strokeLinecap="round" strokeLinejoin="round" d="M6 18 18 6M6 6l12 12" />
                            </svg>
                        </button>
                    </div>
                </div>

                <div className="flex flex-col items-center text-center mb-8">
                    <div className={`w-24 h-24 rounded-full flex items-center justify-center text-3xl font-bold mb-4 ${
                        selectedEmployee.memberStatus === 'disabled' ? 'bg-red-50 text-red-600 dark:bg-red-900/30 dark:text-red-400' 
                        : selectedEmployee.memberStatus === 'pending' ? 'bg-amber-50 text-amber-600 dark:bg-amber-900/30 dark:text-amber-400'
                        : 'bg-primary-100 text-primary-700'
                    }`}>
                        {(selectedEmployee.name || selectedEmployee.email || '?')[0]?.toUpperCase()}
                    </div>
                    {editingId === selectedEmployee.id ? (
                        <div className="w-full mt-2 space-y-3 text-left bg-surface-50 dark:bg-surface-800/50 p-4 rounded-xl border border-surface-200 dark:border-surface-700">
                            <div>
                                <label htmlFor={`${fieldId}-name`} className="label text-xs">이름</label>
                                <input id={`${fieldId}-name`} type="text" value={editForm.name} onChange={e => setEditForm({...editForm, name: e.target.value})} className="input w-full py-1.5 text-sm" placeholder="이름" />
                            </div>

                            <div>
                                <label htmlFor={`${fieldId}-position`} className="label text-xs">직급</label>
                                <input id={`${fieldId}-position`} type="text" value={editForm.position} onChange={e => setEditForm({...editForm, position: e.target.value})} className="input w-full py-1.5 text-sm" placeholder="직급 (예: 사원, 팀장)" />
                            </div>
                            <div>
                                <label htmlFor={`${fieldId}-provider-id`} className="label text-xs">제공인력번호</label>
                                <input id={`${fieldId}-provider-id`} type="text" value={editForm.providerId} onChange={e => setEditForm({...editForm, providerId: e.target.value})} className="input w-full py-1.5 text-sm" placeholder="제공인력번호" />
                            </div>
                            <div>
                                <div className="flex items-center justify-between mb-1">
                                    <label htmlFor={`${fieldId}-department`} className="label text-xs !mb-0">부서명</label>
                                    <button
                                        type="button"
                                        onClick={onOpenDeptModal}
                                        className="text-[10px] text-primary-600 hover:text-primary-700 dark:text-primary-400 font-medium px-1.5 py-0.5 rounded bg-primary-50 dark:bg-primary-900/30 transition-colors"
                                    >
                                        + 새 부서
                                    </button>
                                </div>
                                <select
                                    id={`${fieldId}-department`}
                                    value={editForm.department || ''}
                                    onChange={e => setEditForm({ ...editForm, department: e.target.value })}
                                    className="input w-full py-1.5 text-sm"
                                >
                                    <option value="">소속 없음 / 선택 안 함</option>
                                    {organization?.departments?.map((dept, idx) => (
                                        <option key={idx} value={dept}>{dept}</option>
                                    ))}
                                    {editForm.department && !organization?.departments?.includes(editForm.department) && (
                                        <option value={editForm.department}>{editForm.department} (미등록 부서)</option>
                                    )}
                                </select>
                            </div>
                            <div className="pt-2 border-t border-surface-200 dark:border-surface-700">
                                <label htmlFor={`${fieldId}-status`} className="label text-xs text-amber-600 dark:text-amber-400">재직 상태 관리</label>
                                <select
                                    id={`${fieldId}-status`}
                                    value={editForm.status || 'active'}
                                    onChange={e => setEditForm({ ...editForm, status: e.target.value as EditFormType['status'] })}
                                    className="input w-full py-1.5 text-sm"
                                    disabled={selectedEmployee.id === selfUid}
                                >
                                    <option value="active">재직 중</option>
                                    <option value="on_leave">휴직 (로그인 가능, 업무 배제)</option>
                                    <option value="resigned">퇴사 / 차단 (로그인 불가)</option>
                                    <option value="disabled">비활성 (로그인 불가)</option>
                                </select>
                                {editForm.status === 'resigned' && (
                                    <p className="text-[10px] text-red-500 mt-1">퇴사 처리 시 계정이 차단되며 앱에 접속할 수 없습니다.</p>
                                )}
                            </div>
                            {editForm.status === 'on_leave' && (
                                <div>
                                    <label htmlFor={`${fieldId}-leave-reason`} className="label text-xs mt-2">휴직 사유</label>
                                    <input id={`${fieldId}-leave-reason`} type="text" value={editForm.leaveReason || ''} onChange={e => setEditForm({...editForm, leaveReason: e.target.value})} className="input w-full py-1.5 text-sm" placeholder="예: 육아휴직, 병가 등" />
                                </div>
                            )}
                            <div className="flex gap-2 pt-2">
                                <button onClick={() => setEditingId(null)} className="btn-secondary flex-1 py-1.5 text-sm">취소</button>
                                <button onClick={() => onSave(selectedEmployee.id)} className="btn-primary flex-1 py-1.5 text-sm">저장</button>
                            </div>
                        </div>
                    ) : (
                        <>
                            <div className="flex items-center justify-center gap-2">
                                <h4 className="text-xl font-bold text-surface-900 dark:text-surface-100">{selectedEmployee.name || '(이름 없음)'}</h4>
                            </div>
                            <div className="flex gap-2 mt-3">
                                {selectedEmployee.memberStatus === 'active' && (
                                    <span className={`badge ${selectedEmployee.role === 'admin' ? 'badge-primary' : 'badge-neutral'}`}>
                                        {selectedEmployee.role === 'admin' ? '관리자' : '직원'}
                                    </span>
                                )}
                                {selectedEmployee.memberStatus === 'pending' && (
                                    <span className="badge bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-400">가입 대기</span>
                                )}
                                {selectedEmployee.memberStatus === 'disabled' && (
                                    <span className="badge bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-400">비활성</span>
                                )}
                            </div>
                        </>
                    )}
                </div>
                
                {editingId !== selectedEmployee.id && (
                    <div className="space-y-4 border-t border-surface-200 dark:border-surface-700 pt-6 animate-fade-in">
                        <div className="grid grid-cols-2 gap-4">
                            <div>
                                <p className="text-sm font-semibold text-surface-500 dark:text-surface-400 mb-1">직급</p>
                                <p className="text-surface-900 dark:text-surface-100 font-medium">
                                    {selectedEmployee.original.position || <span className="text-surface-400 text-sm font-normal">미등록</span>}
                                </p>
                            </div>
                            <div>
                                <p className="text-sm font-semibold text-surface-500 dark:text-surface-400 mb-1">부서명</p>
                                <p className="text-surface-900 dark:text-surface-100 font-medium">
                                    {selectedEmployee.original.department || <span className="text-surface-400 text-sm font-normal">미등록</span>}
                                </p>
                            </div>
                            <div className="col-span-2">
                                <p className="text-sm font-semibold text-surface-500 dark:text-surface-400 mb-1">제공인력번호</p>
                                <p className="text-surface-900 dark:text-surface-100 font-medium">
                                    {selectedEmployee.original.providerId || <span className="text-surface-400 text-sm font-normal">미등록</span>}
                                </p>
                            </div>
                        </div>
                        <div>
                            <p className="text-sm font-semibold text-surface-500 dark:text-surface-400 mb-1">상태</p>
                            <p className="text-surface-900 dark:text-surface-100 font-medium flex items-center gap-2">
                                <span className={`w-2 h-2 rounded-full ${
                                    selectedEmployee.memberStatus === 'active' ? 'bg-green-500'
                                    : selectedEmployee.memberStatus === 'pending' ? 'bg-amber-500'
                                    : 'bg-red-500'
                                }`}></span>
                                {selectedEmployee.memberStatus === 'active' ? '현재 활동 중' : selectedEmployee.memberStatus === 'pending' ? '가입 대기 중' : '비활성 상태'}
                            </p>
                        </div>
                        <div>
                            <p className="text-sm font-semibold text-surface-500 dark:text-surface-400 mb-1">이메일 계정</p>
                            <p className="text-surface-900 dark:text-surface-100 font-medium break-all">{selectedEmployee.email}</p>
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
}
