import { AllTimeStats } from '../../../hooks/useVoucherUpload';

interface VoucherAllTimeStatsProps {
    allTimeStats: AllTimeStats;
}

export default function VoucherAllTimeStats({ allTimeStats }: VoucherAllTimeStatsProps) {
    return (
        <div className="bg-gradient-to-r from-surface-800 to-surface-900 dark:from-surface-900 dark:to-black rounded-2xl p-5 sm:p-6 text-white shadow-lg relative overflow-hidden">
            <div className="absolute right-0 top-0 w-64 h-64 bg-primary-500/10 rounded-full blur-3xl -translate-y-1/2 translate-x-1/3"></div>
            <div className="absolute left-0 bottom-0 w-48 h-48 bg-emerald-500/10 rounded-full blur-3xl translate-y-1/2 -translate-x-1/2"></div>
            
            <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
                <div className="flex flex-col gap-1.5">
                    <span className="text-surface-400 font-medium text-sm flex items-center gap-2">
                        <svg className="w-4 h-4 text-primary-400" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" d="M20.25 6.375c0 2.278-3.694 4.125-8.25 4.125S3.75 8.653 3.75 6.375m16.5 0c0-2.278-3.694-4.125-8.25-4.125S3.75 4.097 3.75 6.375m16.5 0v11.25c0 2.278-3.694 4.125-8.25-4.125s-8.25-1.847-8.25-4.125V6.375m16.5 0v3.75m-16.5-3.75v3.75m16.5 0v3.75C20.25 16.153 16.556 18 12 18s-8.25-1.847-8.25-4.125v-3.75m16.5 0c0 2.278-3.694 4.125-8.25 4.125s-8.25-1.847-8.25-4.125" />
                        </svg>
                        DB 누적 전체 데이터
                    </span>
                    <h3 className="text-xl sm:text-2xl font-bold tracking-tight">
                        총 {allTimeStats.loading ? '...' : <span className="text-primary-400">{allTimeStats.totalCount.toLocaleString()}</span>}건의 결제 내역이 보관되어 있습니다.
                    </h3>
                </div>
                
                <div className="flex flex-wrap gap-6 sm:gap-10">
                    <div className="flex flex-col gap-1.5 border-l border-surface-700 pl-6">
                        <span className="text-surface-400 text-[11px] font-semibold uppercase tracking-wider">데이터 수집 기간</span>
                        <span className="font-semibold text-surface-100 flex items-center gap-2">
                            {allTimeStats.loading ? '계산 중...' : (
                                <>
                                    <span className="bg-surface-800/80 backdrop-blur-sm px-2.5 py-1 rounded-md text-sm shadow-inner">{allTimeStats.startDate}</span>
                                    <span className="text-surface-500 font-light">~</span>
                                    <span className="bg-surface-800/80 backdrop-blur-sm px-2.5 py-1 rounded-md text-sm shadow-inner">{allTimeStats.endDate}</span>
                                </>
                            )}
                        </span>
                    </div>
                    <div className="flex flex-col gap-1.5 border-l border-surface-700 pl-6">
                        <span className="text-surface-400 text-[11px] font-semibold uppercase tracking-wider">결제 이력 대상자 수</span>
                        <span className="font-extrabold text-2xl text-emerald-400">
                            {allTimeStats.loading ? '...' : allTimeStats.uniqueBeneficiaries.toLocaleString()}<span className="text-sm text-emerald-600 ml-1 font-semibold">명</span>
                        </span>
                    </div>
                </div>
            </div>
        </div>
    );
}
