/**
 * PendingRecordsList — 승인 대기 기록 리스트
 * AdminDashboard에서 분리된 서브컴포넌트
 */
import type { ActivityRecord } from '../../../types/activityRecord';

interface PendingRecordsListProps {
    pendingRecords: ActivityRecord[];
    pendingCount: number;
    onSelectRecord: (recordId: string) => void;
}

export default function PendingRecordsList({ pendingRecords, pendingCount, onSelectRecord }: PendingRecordsListProps) {
    return (
        <>
            <h2 className="text-lg font-bold text-surface-900 dark:text-surface-100 mb-4 flex items-center gap-2">
                <span>승인 대기 기록</span>
                {pendingCount > 0 && (
                    <span className="bg-amber-100 text-amber-700 text-xs px-2 py-0.5 rounded-full font-medium">
                        {pendingCount}건 처리 필요
                    </span>
                )}
            </h2>
            <div className="glass-card overflow-hidden mb-8">
                {pendingRecords.length > 0 ? (
                    <div className="divide-y divide-surface-100 dark:divide-surface-800 max-h-[300px] overflow-y-auto">
                        {pendingRecords.map(record => (
                            <button 
                                key={record.id} 
                                onClick={() => onSelectRecord(record.id)}
                                className="w-full text-left p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 hover:bg-surface-50 dark:hover:bg-surface-800/50 transition-colors"
                            >
                                <div>
                                    <div className="flex items-center gap-2 mb-1">
                                        <span className="font-semibold text-surface-900 dark:text-surface-100">{record.beneficiaryName}</span>
                                        <span className="text-xs bg-amber-100 text-amber-700 px-2 py-0.5 rounded-full font-medium">검토 대기</span>
                                        <span className="text-xs bg-primary-100 text-primary-700 dark:bg-primary-900/30 dark:text-primary-300 px-2 py-0.5 rounded-full">
                                            {record.programCategory}
                                        </span>
                                    </div>
                                    <p className="text-sm text-surface-500 dark:text-surface-400 line-clamp-1">{record.supportContent || '내용 없음'}</p>
                                </div>
                                <div className="text-left sm:text-right text-xs text-surface-400">
                                    <p>{record.date}</p>
                                    <p className="mt-0.5">작성: {new Date(record.createdAt).toLocaleString('ko-KR')}</p>
                                </div>
                            </button>
                        ))}
                    </div>
                ) : (
                    <div className="p-8 text-center">
                        <div className="text-4xl mb-3 text-surface-300">✅</div>
                        <p className="text-surface-500 dark:text-surface-400 font-medium">모든 기록의 검토가 완료되었습니다.</p>
                    </div>
                )}
            </div>
        </>
    );
}
