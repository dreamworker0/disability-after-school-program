import { useMemo } from 'react';
import { SavedVoucher } from '../../../hooks/useVoucherUpload';
import { sumVoucherContribution } from '../../../utils/voucherPaymentRules';

interface VoucherDashboardWidgetsProps {
    filteredList: SavedVoucher[];
    totalBeneficiariesCount: number;
}

export default function VoucherDashboardWidgets({ filteredList, totalBeneficiariesCount }: VoucherDashboardWidgetsProps) {
    // 날짜 범위 통계
    const dateRange = useMemo(() => {
        if (!filteredList.length) return null;
        const dates = filteredList
            .map(v => v.approvedAt)
            .filter(Boolean)
            .sort();
        return { min: dates[0], max: dates[dates.length - 1] };
    }, [filteredList]);

    // 대시보드 지표 — 통계·활동기록 대조와 같은 합산 규칙(취소 행 제외, 인정결제 0)을 쓴다.
    const totals = useMemo(() => sumVoucherContribution(filteredList), [filteredList]);
    const totalAmount = totals.amount;
    const totalUsedHours = Math.round(totals.minutes / 6) / 10; // 소수 1자리

    // 이용자 통계
    const activeBeneficiariesCount = useMemo(() => {
        const uniqueNames = new Set(filteredList.map(v => v.beneficiaryName));
        return uniqueNames.size;
    }, [filteredList]);

    const usageRate = totalBeneficiariesCount > 0 
        ? Math.round((activeBeneficiariesCount / totalBeneficiariesCount) * 100) 
        : 0;
    
    const inactiveCount = Math.max(0, totalBeneficiariesCount - activeBeneficiariesCount);

    return (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="glass-card p-5 flex flex-col justify-center border-l-4 border-l-surface-400 dark:border-l-surface-600 relative overflow-hidden group">
                <div className="absolute -right-4 -top-4 opacity-5 group-hover:opacity-10 transition-opacity">
                    <svg className="w-24 h-24 text-surface-900 dark:text-white" fill="currentColor" viewBox="0 0 24 24"><path d="M19 3H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm-5 14H7v-2h7v2zm3-4H7v-2h10v2zm0-4H7V7h10v2z"/></svg>
                </div>
                <span className="text-xs font-semibold text-surface-500 mb-1 relative z-10">결제 승인 건수</span>
                <span className="text-2xl font-extrabold text-surface-900 dark:text-surface-100 relative z-10">{filteredList.length.toLocaleString()} <span className="text-sm font-medium text-surface-500">건</span></span>
                {dateRange && (
                    <p className="text-[10px] text-surface-400 mt-2 relative z-10">{dateRange.min} ~ {dateRange.max}</p>
                )}
            </div>

            <div className="glass-card p-5 flex flex-col justify-center border-l-4 border-l-primary-500 relative overflow-hidden group">
                <div className="absolute -right-4 -top-4 opacity-5 group-hover:opacity-10 transition-opacity">
                    <svg className="w-24 h-24 text-primary-900 dark:text-primary-300" fill="currentColor" viewBox="0 0 24 24"><path d="M11.8 10.9c-2.27-.59-3-1.2-3-2.15 0-1.09 1.01-1.85 2.7-1.85 1.78 0 2.44.85 2.5 2.1h2.21c-.07-1.72-1.12-3.3-3.21-3.81V3h-3v2.16c-1.94.42-3.5 1.68-3.5 3.61 0 2.31 1.91 3.46 4.7 4.13 2.5.6 3 1.48 3 2.41 0 .69-.49 1.79-2.7 1.79-2.06 0-2.87-.92-2.98-2.1h-2.2c.12 2.19 1.76 3.42 3.68 3.83V21h3v-2.15c1.95-.37 3.5-1.5 3.5-3.55 0-2.84-2.43-3.81-4.7-4.4z"/></svg>
                </div>
                <span className="text-xs font-semibold text-surface-500 mb-1 relative z-10">총 결제 금액</span>
                <span className="text-2xl font-extrabold text-primary-600 dark:text-primary-400 relative z-10">{totalAmount.toLocaleString()} <span className="text-sm font-medium text-primary-700/50">원</span></span>
                <p className="text-[10px] text-surface-400 mt-2 relative z-10">승인·매입취소, 인정결제 제외</p>
            </div>

            <div className="glass-card p-5 flex flex-col justify-center border-l-4 border-l-emerald-500 relative overflow-hidden group">
                <div className="absolute -right-4 -top-4 opacity-5 group-hover:opacity-10 transition-opacity">
                    <svg className="w-24 h-24 text-emerald-900 dark:text-emerald-300" fill="currentColor" viewBox="0 0 24 24"><path d="M11.99 2C6.47 2 2 6.48 2 12s4.47 10 9.99 10C17.52 22 22 17.52 22 12S17.52 2 11.99 2zM12 20c-4.42 0-8-3.58-8-8s3.58-8 8-8 8 3.58 8 8-3.58 8-8 8zm.5-13H11v6l5.25 3.15.75-1.23-4.5-2.67z"/></svg>
                </div>
                <span className="text-xs font-semibold text-surface-500 mb-1 relative z-10">총 제공 시간</span>
                <span className="text-2xl font-extrabold text-emerald-600 dark:text-emerald-400 relative z-10">{totalUsedHours.toLocaleString()} <span className="text-sm font-medium text-emerald-700/50">시간</span></span>
                <p className="text-[10px] text-surface-400 mt-2 relative z-10">승인·매입취소, 인정결제 제외</p>
            </div>

            <div className="glass-card p-5 flex flex-col justify-center border-l-4 border-l-violet-500 relative overflow-hidden group">
                <div className="absolute -right-4 -top-4 opacity-5 group-hover:opacity-10 transition-opacity">
                    <svg className="w-24 h-24 text-violet-900 dark:text-violet-300" fill="currentColor" viewBox="0 0 24 24"><path d="M16 11c1.66 0 2.99-1.34 2.99-3S17.66 5 16 5c-1.66 0-3 1.34-3 3s1.34 3 3 3zm-8 0c1.66 0 2.99-1.34 2.99-3S9.66 5 8 5C6.34 5 5 6.34 5 8s1.34 3 3 3zm0 2c-2.33 0-7 1.17-7 3.5V19h14v-2.5c0-2.33-4.67-3.5-7-3.5zm8 0c-.29 0-.62.02-.97.05 1.16.84 1.97 1.97 1.97 3.45V19h6v-2.5c0-2.33-4.67-3.5-7-3.5z"/></svg>
                </div>
                <div className="flex items-center justify-between mb-1 relative z-10">
                    <span className="text-xs font-semibold text-surface-500">당월 이용자 현황</span>
                    <span className="text-[10px] font-bold px-1.5 py-0.5 bg-violet-100 text-violet-700 dark:bg-violet-900/30 dark:text-violet-300 rounded">
                        이용률 {usageRate}%
                    </span>
                </div>
                <div className="flex items-end gap-2 relative z-10">
                    <span className="text-2xl font-extrabold text-violet-600 dark:text-violet-400">
                        {activeBeneficiariesCount.toLocaleString()} <span className="text-sm font-medium text-violet-700/50">명</span>
                    </span>
                    <span className="text-xs font-medium text-surface-400 mb-1">
                        / 전체 {totalBeneficiariesCount}명
                    </span>
                </div>
                <p className="text-[10px] text-surface-400 mt-2 relative z-10">
                    결제 내역 없음: <span className="text-rose-500 font-semibold">{inactiveCount}명</span>
                </p>
            </div>
        </div>
    );
}
