/**
 * OrgManagement — 기관 관리 페이지
 * 활성 기관 카드: OrgCard, 삭제된 기관 카드: DeletedOrgCard 서브 컴포넌트 사용
 * 상태/데이터 로딩/핸들러 로직은 useOrgManagement 훅에 위임하고, 이 컴포넌트는 프레젠테이션만 담당한다.
 * 멤버 데이터는 기관 카드를 펼칠 때 레이지 로딩
 */
import OrgCard from './OrgCard';
import DeletedOrgCard from './DeletedOrgCard';
import WithdrawnOrgCard from './WithdrawnOrgCard';
import useOrgManagement from '../../hooks/useOrgManagement';

export default function OrgManagement() {
    const {
        deletedOrgs,
        withdrawnOrgs,
        loading,
        membersMap,
        memberCountMap,
        loadingMembers,
        expandedOrg,
        searchQuery,
        setSearchQuery,
        changingRole,
        activeTab,
        setActiveTab,
        deletingOrgId,
        toggleExpand,
        handleDelete,
        handleRestore,
        handlePermanentDelete,
        handleRoleChange,
        handleRemoveMember,
        handleEditOrg,
        handleRestoreUser,
        activeOrgs,
        inactiveOrgs,
        baseOrgs,
        filteredOrgs,
    } = useOrgManagement();

    if (loading) {
        return (
            <div className="flex items-center justify-center py-20">
                <div className="w-8 h-8 spinner" />
            </div>
        );
    }

    return (
        <div className="max-w-4xl mx-auto animate-fade-in">
            <div className="mb-6">
                <h1 className="text-2xl font-bold text-surface-900 dark:text-surface-100">기관 관리</h1>
                <p className="text-sm text-surface-500 dark:text-surface-400 mt-1">승인된 기관 목록을 관리하세요</p>
            </div>

            {/* 탭 */}
            <div className="flex gap-1 mb-4 bg-surface-100 dark:bg-surface-800 rounded-xl p-1">
                <button
                    onClick={() => setActiveTab('active')}
                    className={`flex-1 py-2 px-4 rounded-lg text-sm font-medium transition-all
                        ${activeTab === 'active' ? 'bg-white dark:bg-surface-700 text-surface-900 dark:text-surface-100 shadow-sm' : 'text-surface-500 dark:text-surface-400 hover:text-surface-700 dark:text-surface-300'}`}
                >
                    활성 기관 ({activeOrgs.length})
                </button>
                <button
                    onClick={() => setActiveTab('inactive')}
                    className={`flex-1 py-2 px-4 rounded-lg text-sm font-medium transition-all
                        ${activeTab === 'inactive' ? 'bg-white dark:bg-surface-700 text-amber-600 dark:text-amber-400 shadow-sm' : 'text-surface-500 dark:text-surface-400 hover:text-surface-700 dark:text-surface-300'}`}
                >
                    미활성 기관 ({inactiveOrgs.length})
                </button>
                <button
                    onClick={() => setActiveTab('withdrawn')}
                    className={`flex-1 py-2 px-4 rounded-lg text-sm font-medium transition-all
                        ${activeTab === 'withdrawn' ? 'bg-white dark:bg-surface-700 text-orange-600 dark:text-orange-400 shadow-sm' : 'text-surface-500 dark:text-surface-400 hover:text-surface-700 dark:text-surface-300'}`}
                >
                    탈퇴 기관 ({withdrawnOrgs.length})
                </button>
                <button
                    onClick={() => setActiveTab('deleted')}
                    className={`flex-1 py-2 px-4 rounded-lg text-sm font-medium transition-all
                        ${activeTab === 'deleted' ? 'bg-white dark:bg-surface-700 text-red-600 dark:text-red-400 shadow-sm' : 'text-surface-500 dark:text-surface-400 hover:text-surface-700 dark:text-surface-300'}`}
                >
                    삭제된 기관 ({deletedOrgs.length})
                </button>
            </div>

            {/* 검색 */}
            {(activeTab === 'active' || activeTab === 'inactive') && baseOrgs.length > 0 && (
                <div className="mb-4">
                    <div className="relative">
                        <svg aria-hidden="true" className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-surface-400" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" d="m21 21-5.197-5.197m0 0A7.5 7.5 0 1 0 5.196 5.196a7.5 7.5 0 0 0 10.607 10.607Z" />
                        </svg>
                        <input
                            type="text"
                            aria-label="기관 검색"
                            value={searchQuery}
                            onChange={e => setSearchQuery(e.target.value)}
                            className="input pl-10"
                            placeholder="기관명, 고유번호, 주소, 신청자 검색"
                        />
                    </div>
                </div>
            )}

            {/* 활성/미활성 기관 탭 */}
            {(activeTab === 'active' || activeTab === 'inactive') && (
                baseOrgs.length === 0 ? (
                    <div className="glass-card p-12 text-center">
                        {activeTab === 'inactive' ? (
                            <>
                                <div className="text-4xl mb-3">🎉</div>
                                <p className="text-surface-400 text-lg font-medium">모든 기관에 직원이 등록되어 있습니다</p>
                            </>
                        ) : (
                            <>
                                <svg className="w-16 h-16 mx-auto text-surface-200 mb-4" fill="none" viewBox="0 0 24 24" strokeWidth={1} stroke="currentColor">
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M2.25 21h19.5M3.75 3v18m16.5-18v18M5.25 3h13.5M5.25 21h13.5" />
                                </svg>
                                <p className="text-surface-400 text-lg font-medium">등록된 기관이 없습니다</p>
                            </>
                        )}
                    </div>
                ) : filteredOrgs.length === 0 ? (
                    <div className="glass-card p-12 text-center">
                        <div className="text-4xl mb-3">🔍</div>
                        <p className="text-surface-400 font-medium">검색 결과가 없습니다</p>
                    </div>
                ) : (
                    <div className="grid gap-2">
                        {filteredOrgs.map((org) => (
                            <OrgCard
                                key={org.id}
                                org={org}
                                members={membersMap[org.id] || []}
                                memberCount={memberCountMap[org.id] || 0}
                                isExpanded={expandedOrg === org.id}
                                changingRole={changingRole}
                                loadingMembers={loadingMembers[org.id] || false}
                                onToggle={toggleExpand}
                                onDelete={handleDelete}
                                onEditOrg={handleEditOrg}
                                onRoleChange={handleRoleChange}
                                onRemoveMember={handleRemoveMember}
                                onRestoreUser={handleRestoreUser}
                            />
                        ))}
                    </div>
                )
            )}

            {/* 탈퇴 기관 탭 */}
            {activeTab === 'withdrawn' && (
                withdrawnOrgs.length === 0 ? (
                    <div className="glass-card p-12 text-center">
                        <div className="text-4xl mb-3">✨</div>
                        <p className="text-surface-400 font-medium">자진 탈퇴한 기관이 없습니다</p>
                    </div>
                ) : (
                    <div className="grid gap-2">
                        {withdrawnOrgs.map((org) => (
                            <WithdrawnOrgCard
                                key={org.id}
                                org={org}
                                isDeleting={deletingOrgId === org.id}
                                onRestore={handleRestore}
                                onPermanentDelete={handlePermanentDelete}
                            />
                        ))}
                    </div>
                )
            )}

            {/* 삭제된 기관 탭 */}
            {activeTab === 'deleted' && (
                deletedOrgs.length === 0 ? (
                    <div className="glass-card p-12 text-center">
                        <div className="text-4xl mb-3">✨</div>
                        <p className="text-surface-400 font-medium">삭제된 기관이 없습니다</p>
                    </div>
                ) : (
                    <div className="grid gap-2">
                        {deletedOrgs.map((org) => (
                            <DeletedOrgCard
                                key={org.id}
                                org={org}
                                isDeleting={deletingOrgId === org.id}
                                onRestore={handleRestore}
                                onPermanentDelete={handlePermanentDelete}
                            />
                        ))}
                    </div>
                )
            )}
        </div>
    );
}
