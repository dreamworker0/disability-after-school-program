import { memo } from 'react';
import type { UnifiedMember } from '../../../hooks/useEmployeeManager';
import type { User, UserRole } from '../../../types/user';

interface EmployeeListProps {
    stats: Record<string, number>;
    searchQuery: string;
    setSearchQuery: (q: string) => void;
    filteredUnifiedList: UnifiedMember[];
    selfUid: string | undefined;
    selectedEmployeeId: string | null;
    setSelectedEmployeeId: (id: string | null) => void;
    handleChangeRole: (emp: User, role: UserRole) => void;
    handleEditEmployee: (emp: User) => void;
    handleDeleteEmployee: (emp: User) => void;
    handleDeletePreRegistered: (id: string) => void;
    handleRestoreEmployee: (emp: User) => void;
}

function EmployeeList({
    stats,
    searchQuery,
    setSearchQuery,
    filteredUnifiedList,
    selfUid,
    selectedEmployeeId,
    setSelectedEmployeeId,
    handleChangeRole,
    handleEditEmployee,
    handleDeleteEmployee,
    handleDeletePreRegistered,
    handleRestoreEmployee,
}: EmployeeListProps) {
    return (
        <div className="flex-1 w-full flex flex-col gap-4">
            {/* 검색 */}
            {stats.total > 0 && (
                <div className="relative">
                    <svg className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-surface-400" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" d="m21 21-5.197-5.197m0 0A7.5 7.5 0 1 0 5.196 5.196a7.5 7.5 0 0 0 10.607 10.607Z" />
                    </svg>
                    <input type="text" value={searchQuery} onChange={e => setSearchQuery(e.target.value)} className="input pl-10" placeholder="이름, 이메일 검색" />
                </div>
            )}

            {/* 통합 직원 목록 */}
            {stats.total === 0 ? (
                <div className="glass-card p-12 text-center">
                    <svg className="w-16 h-16 mx-auto text-surface-200 mb-4" fill="none" viewBox="0 0 24 24" strokeWidth={1} stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M18 18.72a9.094 9.094 0 0 0 3.741-.479 3 3 0 0 0-4.682-2.72m.94 3.198.001.031c0 .225-.012.447-.037.666A11.944 11.944 0 0 1 12 21c-2.17 0-4.207-.576-5.963-1.584A6.062 6.062 0 0 1 6 18.719m12 0a5.971 5.971 0 0 0-.941-3.197m0 0A5.995 5.995 0 0 0 12 12.75a5.995 5.995 0 0 0-5.058 2.772m0 0a3 3 0 0 0-4.681 2.72 8.986 8.986 0 0 0 3.74.477m.94-3.197a5.971 5.971 0 0 0-.94 3.197M15 6.75a3 3 0 1 1-6 0 3 3 0 0 1 6 0Zm6 3a2.25 2.25 0 1 1-4.5 0 2.25 2.25 0 0 1 4.5 0Zm-13.5 0a2.25 2.25 0 1 1-4.5 0 2.25 2.25 0 0 1 4.5 0Z" />
                    </svg>
                    <p className="text-surface-400 text-lg font-medium">등록된 직원이 없습니다</p>
                    <p className="text-sm text-surface-300 mt-1">초대 링크를 직원들에게 공유하세요</p>
                </div>
            ) : filteredUnifiedList.length === 0 ? (
                <div className="glass-card p-12 text-center">
                    <div className="text-4xl mb-3">🔍</div>
                    <p className="text-surface-400 font-medium">검색 결과가 없습니다</p>
                </div>
            ) : (
                <div className="space-y-3">
                    {filteredUnifiedList.map((member) => {
                        const isSelf = member.id === selfUid;
                        const isActive = member.memberStatus === 'active';
                        const isLeave = member.memberStatus === 'on_leave';
                        const isResigned = member.memberStatus === 'resigned';
                        const isPending = member.memberStatus === 'pending';
                        const isDisabled = member.memberStatus === 'disabled';

                        const isEditable = isActive || isLeave;
                        const isRestorable = isDisabled || isResigned;

                        // 아바타 색상
                        const avatarBg = isRestorable
                            ? 'bg-red-50 dark:bg-red-900/30'
                            : isPending
                                ? 'bg-amber-50 dark:bg-amber-900/30'
                                : isLeave
                                    ? 'bg-blue-50 dark:bg-blue-900/30'
                                    : 'bg-primary-100';
                        const avatarText = isRestorable
                            ? 'text-red-600 dark:text-red-400'
                            : isPending
                                ? 'text-amber-600 dark:text-amber-400'
                                : isLeave
                                    ? 'text-blue-600 dark:text-blue-400'
                                    : 'text-primary-700';

                        // 카드 테두리
                        const cardBorder = isRestorable
                            ? 'border-l-4 border-red-400 dark:border-red-500'
                            : isPending
                                ? 'border-l-4 border-amber-400 dark:border-amber-500'
                                : isLeave
                                    ? 'border-l-4 border-blue-400 dark:border-blue-500'
                                    : '';
                        const cardOpacity = (isRestorable || isPending) ? 'opacity-80' : '';

                        return (
                            <div
                                key={`${member.memberStatus}-${member.id}`}
                                role="button"
                                tabIndex={0}
                                aria-label={`${member.name || member.email} 선택`}
                                className={`glass-card p-4 hover:shadow-glass-lg transition-all cursor-pointer ${cardBorder} ${cardOpacity} ${selectedEmployeeId === member.id ? 'ring-2 ring-primary-500 bg-primary-50/50 dark:bg-primary-900/20' : ''}`}
                                onClick={() => setSelectedEmployeeId(member.id)}
                                onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setSelectedEmployeeId(member.id); } }}
                            >
                                <div className="flex items-center gap-4">
                                    {/* 아바타 */}
                                    <div className={`w-10 h-10 rounded-full ${avatarBg} flex items-center justify-center ${avatarText} font-bold flex-shrink-0`}>
                                        {(member.name || member.email || '?')[0]?.toUpperCase()}
                                    </div>

                                    {/* 정보 */}
                                    <div className="flex-1 min-w-0">
                                        <div className="flex items-center gap-2 flex-wrap">
                                            <p className="font-medium text-surface-900 dark:text-surface-100 truncate">{member.name || '(이름 없음)'}</p>
                                            {isDisabled && (
                                                <span className="px-1.5 py-0.5 rounded text-[10px] font-medium bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400">
                                                    비활성
                                                </span>
                                            )}
                                            {isResigned && (
                                                <span className="px-1.5 py-0.5 rounded text-[10px] font-medium bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400">
                                                    퇴사
                                                </span>
                                            )}
                                            {isLeave && (
                                                <span className="px-1.5 py-0.5 rounded text-[10px] font-medium bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400">
                                                    휴직
                                                </span>
                                            )}
                                            {member.role === 'admin' && !isPending && (
                                                <span className="px-1.5 py-0.5 rounded text-[10px] font-medium bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400">
                                                    관리자
                                                </span>
                                            )}
                                            {isPending && (
                                                <span className="badge bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-400 text-xs">가입 대기</span>
                                            )}
                                            {isSelf && <span className="badge badge-neutral text-xs">나</span>}
                                        </div>
                                        {member.email && <p className="text-sm text-surface-400 truncate">{member.email}</p>}
                                    </div>

                                    {/* 액션 버튼 */}
                                    <div className="flex items-center gap-1 flex-shrink-0">
                                        {/* 활성/휴직 직원: 역할 변경 + 편집 + 비활성화 */}
                                        {isEditable && (
                                            <>
                                                <select
                                                    value={member.role || 'employee'}
                                                    onChange={(e) => handleChangeRole(member.original, e.target.value as UserRole)}
                                                    onClick={(e) => e.stopPropagation()}
                                                    disabled={isSelf}
                                                    title={isSelf ? '자신의 역할은 변경할 수 없습니다' : ''}
                                                    className={`text-xs border border-surface-200 dark:border-surface-600 rounded-lg px-2 py-1 bg-white dark:bg-surface-800 text-surface-600 dark:text-surface-400 focus:outline-none focus:ring-2 focus:ring-primary-500/30 ${isSelf ? 'opacity-40 cursor-not-allowed' : ''}`}
                                                >
                                                    <option value="employee">직원</option>
                                                    <option value="admin">관리자</option>
                                                </select>
                                                <button 
                                                    onClick={(e) => { e.stopPropagation(); handleEditEmployee(member.original); }} 
                                                    className="btn-icon btn-sm text-surface-400 hover:text-primary-600"
                                                >
                                                    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor">
                                                        <path strokeLinecap="round" strokeLinejoin="round" d="m16.862 4.487 1.687-1.688a1.875 1.875 0 1 1 2.652 2.652L10.582 16.07a4.5 4.5 0 0 1-1.897 1.13L6 18l.8-2.685a4.5 4.5 0 0 1 1.13-1.897l8.932-8.931Z" />
                                                    </svg>
                                                </button>
                                                <button
                                                    onClick={(e) => { e.stopPropagation(); handleDeleteEmployee(member.original); }}
                                                    disabled={isSelf}
                                                    title={isSelf ? '자기 자신은 삭제할 수 없습니다' : ''}
                                                    className={`btn-icon btn-sm ${isSelf ? 'text-surface-200 cursor-not-allowed' : 'text-surface-400 hover:text-red-500'}`}
                                                >
                                                    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor">
                                                        <path strokeLinecap="round" strokeLinejoin="round" d="m14.74 9-.346 9m-4.788 0L9.26 9m9.968-3.21c.342.052.682.107 1.022.166m-1.022-.165L18.16 19.673a2.25 2.25 0 0 1-2.244 2.077H8.084a2.25 2.25 0 0 1-2.244-2.077L4.772 5.79m14.456 0a48.108 48.108 0 0 0-3.478-.397m-12 .562c.34-.059.68-.114 1.022-.165m0 0a48.11 48.11 0 0 1 3.478-.397m7.5 0v-.916c0-1.18-.91-2.164-2.09-2.201a51.964 51.964 0 0 0-3.32 0c-1.18.037-2.09 1.022-2.09 2.201v.916m7.5 0a48.667 48.667 0 0 0-7.5 0" />
                                                    </svg>
                                                </button>
                                            </>
                                        )}

                                        {/* 가입 대기: 삭제만 */}
                                        {isPending && (
                                            <button
                                                onClick={(e) => { e.stopPropagation(); handleDeletePreRegistered(member.id); }}
                                                className="btn-icon btn-sm text-surface-400 hover:text-red-500"
                                                title="사전 등록 취소"
                                            >
                                                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor">
                                                    <path strokeLinecap="round" strokeLinejoin="round" d="m14.74 9-.346 9m-4.788 0L9.26 9m9.968-3.21c.342.052.682.107 1.022.166m-1.022-.165L18.16 19.673a2.25 2.25 0 0 1-2.244 2.077H8.084a2.25 2.25 0 0 1-2.244-2.077L4.772 5.79m14.456 0a48.108 48.108 0 0 0-3.478-.397m-12 .562c.34-.059.68-.114 1.022-.165m0 0a48.11 48.11 0 0 1 3.478-.397m7.5 0v-.916c0-1.18-.91-2.164-2.09-2.201a51.964 51.964 0 0 0-3.32 0c-1.18.037-2.09 1.022-2.09 2.201v.916m7.5 0a48.667 48.667 0 0 0-7.5 0" />
                                                </svg>
                                            </button>
                                        )}

                                        {/* 비활성/퇴사: 재직으로 복구 */}
                                        {isRestorable && (
                                            <button
                                                onClick={(e) => { e.stopPropagation(); handleRestoreEmployee(member.original); }}
                                                className="btn-sm text-xs px-3 py-1.5 bg-accent-50 text-accent-700 hover:bg-accent-100 dark:bg-accent-900/30 dark:text-accent-400 dark:hover:bg-accent-900/50 rounded-lg font-medium transition-colors"
                                            >
                                                활성화
                                            </button>
                                        )}
                                    </div>
                                </div>
                            </div>
                        );
                    })}
                </div>
            )}
        </div>
    );
}

export default memo(EmployeeList);

