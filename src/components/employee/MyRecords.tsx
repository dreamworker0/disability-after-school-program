import { useMemo } from 'react';
import { useMyRecords } from '../../hooks/useMyRecords';
import MyStatsSummary from './MyStatsSummary';
import { Clock, User, CalendarDays } from 'lucide-react';

function formatDateWithDay(dateStr: string) {
    if (!dateStr) return '';
    const date = new Date(dateStr);
    if (isNaN(date.getTime())) return dateStr;
    const days = ['일', '월', '화', '수', '목', '금', '토'];
    const month = date.getMonth() + 1;
    const day = date.getDate();
    const dayOfWeek = days[date.getDay()];
    return `${month}월 ${day}일 (${dayOfWeek})`;
}

export default function MyRecords() {
    const { thisMonthRecords, lastMonthRecords, isLoading } = useMyRecords();

    const { groupedRecords, sortedDates } = useMemo(() => {
        const grouped = thisMonthRecords.reduce((acc, record) => {
            const date = record.date || 'unknown';
            if (!acc[date]) acc[date] = [];
            acc[date].push(record);
            return acc;
        }, {} as Record<string, typeof thisMonthRecords>);

        // 날짜 그룹 내부는 시작 시간(HH:mm) 오름차순으로 정렬. 시간 없는 기록은 뒤로.
        Object.values(grouped).forEach(records => {
            records.sort((a, b) => {
                if (!a.startTime) return 1;
                if (!b.startTime) return -1;
                return a.startTime.localeCompare(b.startTime);
            });
        });

        const dates = Object.keys(grouped).sort((a, b) => new Date(b).getTime() - new Date(a).getTime());
        return { groupedRecords: grouped, sortedDates: dates };
    }, [thisMonthRecords]);

    return (
        <div className="max-w-lg mx-auto animate-fade-in pb-20">
            <h1 className="text-lg font-bold text-surface-900 dark:text-surface-100 mb-5">내 활동기록</h1>
            
            {isLoading ? (
                <div className="text-center py-10">
                    <p className="text-surface-500 dark:text-surface-400">데이터를 불러오는 중입니다...</p>
                </div>
            ) : (
                <>
                    <MyStatsSummary 
                        thisMonthRecords={thisMonthRecords} 
                        lastMonthRecords={lastMonthRecords} 
                    />

                    <h2 className="text-xs font-semibold text-surface-500 dark:text-surface-400 mt-6 mb-3">
                        이번 달 작성한 활동 일지
                    </h2>

                    <div className="space-y-6">
                        {thisMonthRecords.length === 0 ? (
                            <div className="glass-card p-10 text-center">
                                <div className="text-5xl mb-4">🗒️</div>
                                <p className="text-surface-600 dark:text-surface-400 font-medium">활동 기록이 없습니다.</p>
                                <p className="text-sm text-surface-400 dark:text-surface-500 mt-2">대시보드에서 오늘의 활동 일지를 작성해보세요.</p>
                            </div>
                        ) : (
                            sortedDates.map(date => (
                                <div key={date} className="relative">
                                    <div className="flex items-center gap-2 mb-3 sticky top-14 bg-surface-50/90 dark:bg-surface-950/90 backdrop-blur py-2 z-10">
                                        <CalendarDays size={16} className="text-primary-600 dark:text-primary-400" />
                                        <h3 className="text-sm font-bold text-surface-800 dark:text-surface-200">
                                            {formatDateWithDay(date)}
                                        </h3>
                                        <span className="text-[10px] font-medium px-2 py-0.5 bg-surface-200 dark:bg-surface-800 text-surface-600 dark:text-surface-400 rounded-full">
                                            {groupedRecords[date].length}건
                                        </span>
                                    </div>
                                    <div className="space-y-3">
                                        {groupedRecords[date].map(record => (
                                            <div key={record.id} className="glass-card p-4 ml-1 border-l-4 border-l-primary-500/50">
                                                <div className="flex justify-between items-start mb-2">
                                                    <div>{/* 꼬리표 삭제됨 */}</div>
                                                    {record.paymentApproved && (
                                                        <span className="badge-success text-[10px] font-bold">
                                                            승인됨
                                                        </span>
                                                    )}
                                                </div>
                                                <div className="flex items-center space-x-4 text-sm text-surface-600 dark:text-surface-400 mb-2">
                                                    <div className="flex items-center">
                                                        <User size={14} className="mr-1" />
                                                        {record.beneficiaryName}
                                                    </div>
                                                    <div className="flex items-center">
                                                        <Clock size={14} className="mr-1" />
                                                        {record.startTime} ~ {record.endTime}
                                                    </div>
                                                </div>
                                                <div className="text-sm text-surface-700 dark:text-surface-300 bg-surface-50 dark:bg-surface-800 p-2 rounded">
                                                    <span className="font-semibold text-xs text-surface-500 dark:text-surface-400 block mb-1">제공 내용</span>
                                                    {record.supportContent}
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            ))
                        )}
                    </div>
                </>
            )}
        </div>
    );
}
