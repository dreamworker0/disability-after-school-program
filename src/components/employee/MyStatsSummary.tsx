import { useMemo } from 'react';
import type { ActivityRecord } from '../../types/activityRecord';

interface MyStatsSummaryProps {
    thisMonthRecords: ActivityRecord[];
    lastMonthRecords: ActivityRecord[];
}

/** HH:mm 형태의 시작/종료 시간의 차이를 분 단위로 반환 */
function getDurationMinutes(start?: string, end?: string): number {
    if (!start || !end) return 0;
    const [h1, m1] = start.split(':').map(Number);
    const [h2, m2] = end.split(':').map(Number);
    const diff = (h2 * 60 + m2) - (h1 * 60 + m1);
    return diff > 0 ? diff : 0;
}

/** 이번 달/지난 달 기간 계산 */
function getMonthLabel(offset = 0) {
    const now = new Date();
    const y = now.getFullYear();
    const m = now.getMonth() + offset;
    const d = new Date(y, m, 1);
    return `${d.getFullYear()}년 ${d.getMonth() + 1}월`;
}

// 활동지원 단가 (예시: 시급 16,150원 -> 1분당 약 269원, 여기선 간이로 시간당 16000원으로 계산)
const HOURLY_WAGE = 16150; 

export default function MyStatsSummary({ thisMonthRecords = [], lastMonthRecords = [] }: MyStatsSummaryProps) {
    const thisMonthLabel = useMemo(() => getMonthLabel(0), []);

    const stats = useMemo(() => {
        const count = thisMonthRecords.length;
        const totalMinutes = thisMonthRecords.reduce((acc, rec) => acc + getDurationMinutes(rec.startTime ?? undefined, rec.endTime ?? undefined), 0);
        const totalHours = +(totalMinutes / 60).toFixed(1);
        const expectedIncome = Math.floor(totalHours * HOURLY_WAGE);

        // 일평균 횟수 (1일 ~ 오늘)
        const today = new Date();
        const dayOfMonth = today.getDate();
        const avgDaily = dayOfMonth > 0 ? (count / dayOfMonth).toFixed(1) : '0';

        // 전월 대비
        const prevCount = lastMonthRecords.length;
        const prevMinutes = lastMonthRecords.reduce((acc, rec) => acc + getDurationMinutes(rec.startTime ?? undefined, rec.endTime ?? undefined), 0);
        
        const countChange = prevCount > 0 ? Math.round(((count - prevCount) / prevCount) * 100) : (count > 0 ? 100 : 0);
        const timeChange = prevMinutes > 0 ? Math.round(((totalMinutes - prevMinutes) / prevMinutes) * 100) : (totalMinutes > 0 ? 100 : 0);

        return { count, totalHours, expectedIncome, avgDaily, countChange, timeChange };
    }, [thisMonthRecords, lastMonthRecords]);

    if (thisMonthRecords.length === 0 && lastMonthRecords.length === 0) return null;

    return (
        <div className="mb-4 animate-fade-in">
            <h2 className="text-xs font-semibold text-surface-500 dark:text-surface-400 mb-2">
                {thisMonthLabel} 요약 (일지 기준)
            </h2>
            <div className="grid grid-cols-3 gap-2">
                {/* 서비스 횟수 */}
                <div className="glass-card p-3 text-center flex flex-col justify-center">
                    <p className="text-2xl font-bold text-primary-600 dark:text-primary-400">{stats.count}</p>
                    <p className="text-[10px] text-surface-500 dark:text-surface-400 mt-0.5">서비스 횟수</p>
                    <ChangeIndicator value={stats.countChange} />
                </div>

                {/* 총 제공시간 */}
                <div className="glass-card p-3 text-center flex flex-col justify-center">
                    <p className="text-2xl font-bold text-primary-600 dark:text-primary-400">{stats.totalHours}<span className="text-sm font-normal ml-1">h</span></p>
                    <p className="text-[10px] text-surface-500 dark:text-surface-400 mt-0.5">총 제공시간</p>
                    <ChangeIndicator value={stats.timeChange} />
                </div>

                {/* 예상 급여 */}
                <div className="glass-card p-3 text-center flex flex-col justify-center">
                    <p className="text-[10px] text-surface-500 dark:text-surface-400 mb-0.5">예상 급여(바우처)</p>
                    <p className="text-lg font-bold text-accent-600 dark:text-accent-400 truncate">
                        {stats.expectedIncome.toLocaleString()}<span className="text-xs font-normal ml-0.5">원</span>
                    </p>
                    <p className="text-[9px] text-surface-400 dark:text-surface-500 mt-1">단가: {HOURLY_WAGE.toLocaleString()}/h</p>
                </div>
            </div>
        </div>
    );
}

/** 전월 대비 증감 표시 */
function ChangeIndicator({ value }: { value: number }) {
    if (value === 0) return null;
    const isUp = value > 0;
    return (
        <span className={`text-[10px] font-medium mt-1 ${isUp ? 'text-accent-600 dark:text-accent-400' : 'text-blue-600 dark:text-blue-400'}`}>
            {isUp ? '▲' : '▼'} {Math.abs(value)}%
        </span>
    );
}
