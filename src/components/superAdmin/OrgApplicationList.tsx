import OrgAppCard from './OrgAppCard';
import useOrgApplications from '../../hooks/useOrgApplications';

interface OrgApplicationListProps {
    onCountChange?: () => void;
}

export default function OrgApplicationList({ onCountChange }: OrgApplicationListProps) {
    const {
        tab,
        setTab,
        applications,
        rejectedApps,
        loading,
        actionLoading,
        selectedApp,
        setSelectedApp,
        searchQuery,
        setSearchQuery,
        handleApprove,
        handleReject,
        handleDelete,
        handleMoveToPending,
        handleAiReanalyze,
        currentList,
    } = useOrgApplications(onCountChange);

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
                <h1 className="text-2xl font-bold text-surface-900 dark:text-surface-100">기관 신청 관리</h1>
                <p className="text-sm text-surface-500 dark:text-surface-400 mt-1">기관 신청을 검토하고 관리하세요</p>
            </div>

            {/* 탭 */}
            <div className="flex gap-1 mb-4 bg-surface-100 dark:bg-surface-800 rounded-xl p-1">
                <button
                    onClick={() => setTab('pending')}
                    className={`flex-1 py-2 px-4 rounded-lg text-sm font-medium transition-all ${tab === 'pending'
                        ? 'bg-white dark:bg-surface-700 text-surface-900 dark:text-surface-100 shadow-sm'
                        : 'text-surface-500 dark:text-surface-400 hover:text-surface-700 dark:text-surface-300'
                        }`}
                >
                    대기 중 {applications.length > 0 && (
                        <span className="ml-1 inline-flex items-center justify-center w-5 h-5 text-xs rounded-full bg-amber-100 dark:bg-amber-900/30 text-amber-700 dark:text-amber-300">
                            {applications.length}
                        </span>
                    )}
                </button>
                <button
                    onClick={() => setTab('rejected')}
                    className={`flex-1 py-2 px-4 rounded-lg text-sm font-medium transition-all ${tab === 'rejected'
                        ? 'bg-white dark:bg-surface-700 text-red-600 dark:text-red-400 shadow-sm'
                        : 'text-surface-500 dark:text-surface-400 hover:text-surface-700 dark:text-surface-300'
                        }`}
                >
                    거절됨 {rejectedApps.length > 0 && (
                        <span className="ml-1 inline-flex items-center justify-center w-5 h-5 text-xs rounded-full bg-red-100 dark:bg-red-900/30 text-red-700 dark:text-red-300">
                            {rejectedApps.length}
                        </span>
                    )}
                </button>
            </div>

            {/* 검색 */}
            {(applications.length > 0 || rejectedApps.length > 0) && (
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
                            placeholder="기관명, 신청자, 이메일, 전화번호 검색"
                        />
                    </div>
                </div>
            )}

            {currentList.length === 0 ? (
                <div className="glass-card p-12 text-center">
                    <svg className="w-16 h-16 mx-auto text-surface-200 mb-4" fill="none" viewBox="0 0 24 24" strokeWidth={1} stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M9 12h3.75M9 15h3.75M9 18h3.75m3 .75H18a2.25 2.25 0 0 0 2.25-2.25V6.108c0-1.135-.845-2.098-1.976-2.192a48.424 48.424 0 0 0-1.123-.08m-5.801 0c-.065.21-.1.433-.1.664 0 .414.336.75.75.75h4.5a.75.75 0 0 0 .75-.75 2.25 2.25 0 0 0-.1-.664m-5.8 0A2.251 2.251 0 0 1 13.5 2.25H15c1.012 0 1.867.668 2.15 1.586m-5.8 0c-.376.023-.75.05-1.124.08C9.095 4.01 8.25 4.973 8.25 6.108V8.25m0 0H4.875c-.621 0-1.125.504-1.125 1.125v11.25c0 .621.504 1.125 1.125 1.125h9.75c.621 0 1.125-.504 1.125-1.125V9.375c0-.621-.504-1.125-1.125-1.125H8.25z" />
                    </svg>
                    <p className="text-surface-400 text-lg font-medium">
                        {searchQuery.trim()
                            ? '검색 결과가 없습니다'
                            : tab === 'pending' ? '대기 중인 신청이 없습니다' : '거절된 신청 내역이 없습니다'
                        }
                    </p>
                </div>
            ) : (
                <div className="space-y-4">
                    {currentList.map(app => (
                        <OrgAppCard
                            key={app.id}
                            app={app}
                            tab={tab}
                            actionLoading={actionLoading}
                            selectedApp={selectedApp}
                            onApprove={handleApprove}
                            onReject={handleReject}
                            onDelete={handleDelete}
                            onMoveToPending={handleMoveToPending}
                            onAiReanalyze={handleAiReanalyze}
                            onToggleImage={(id) => setSelectedApp(selectedApp === id ? null : id)}
                        />
                    ))}
                </div>
            )}
        </div>
    );
}
