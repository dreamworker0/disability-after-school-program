import { useMemo } from 'react';
import { SavedVoucher, formatYearMonth } from '../../../hooks/useVoucherUpload';
import { resolveVoucherServiceDate } from '../../../utils/voucherParserUtils';
import { isCancelledVoucherPayment } from '../../../utils/voucherPaymentRules';

interface VoucherListTableProps {
    loadingSaved: boolean;
    filteredList: SavedVoucher[];
    searchName: string;
    selectedMonth: string;
    currentPage: number;
    setCurrentPage: React.Dispatch<React.SetStateAction<number>>;
}

export default function VoucherListTable({
    loadingSaved,
    filteredList,
    searchName,
    selectedMonth,
    currentPage,
    setCurrentPage
}: VoucherListTableProps) {
    const itemsPerPage = 20;
    const totalPages = Math.max(1, Math.ceil(filteredList.length / itemsPerPage));
    
    const paginatedList = useMemo(() => {
        const start = (currentPage - 1) * itemsPerPage;
        return filteredList.slice(start, start + itemsPerPage);
    }, [filteredList, currentPage]);

    // 페이지네이션 버튼 그룹 (5개 단위)
    const pageGroupSize = 5;
    const currentGroup = Math.ceil(currentPage / pageGroupSize);
    const startPage = (currentGroup - 1) * pageGroupSize + 1;
    const endPage = Math.min(startPage + pageGroupSize - 1, totalPages);
    const pageNumbers = Array.from({ length: endPage - startPage + 1 }, (_, i) => startPage + i);

    return (
        <div className="glass-card overflow-hidden">
            <div className="p-4 border-b border-surface-100 dark:border-surface-800 bg-surface-50/50 dark:bg-surface-800/50">
                <h3 className="text-sm font-bold text-surface-700 dark:text-surface-300">결제 내역 목록</h3>
            </div>
            <div className="p-4">
                {loadingSaved && (
                    <div className="flex justify-center py-8">
                        <div className="w-6 h-6 spinner" />
                    </div>
                )}
                {!loadingSaved && filteredList.length === 0 && (
                    <div className="text-center py-12">
                        <svg className="w-12 h-12 text-surface-300 mx-auto mb-3" fill="none" viewBox="0 0 24 24" strokeWidth={1} stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 14.25v-2.625a3.375 3.375 0 0 0-3.375-3.375h-1.5A1.125 1.125 0 0 1 13.5 7.125v-1.5a3.375 3.375 0 0 0-3.375-3.375H8.25m2.25 0H5.625c-.621 0-1.125.504-1.125 1.125v17.25c0 .621.504 1.125 1.125 1.125h12.75c.621 0 1.125-.504 1.125-1.125V11.25a9 9 0 0 0-9-9Z" />
                        </svg>
                        <p className="text-sm text-surface-500 font-medium">
                            {searchName ? `"${searchName}"에 해당하는 결제 내역이 없습니다` : `${formatYearMonth(selectedMonth)} 등록된 결제 내역이 없습니다.`}
                        </p>
                    </div>
                )}
                {!loadingSaved && filteredList.length > 0 && (
                    <div className="space-y-4">
                        <div className="space-y-2">
                            {paginatedList.map(v => (
                                <div key={v.id} className="flex flex-col sm:flex-row sm:items-center gap-3 p-3 rounded-lg hover:bg-surface-50 dark:hover:bg-surface-800/50 transition-colors border border-transparent hover:border-surface-200 dark:hover:border-surface-700">
                                    <div className="flex items-center gap-4 flex-1">
                                        <div className="text-center shrink-0 w-16 bg-surface-100 dark:bg-surface-800 rounded py-1">
                                            <p className="text-xs font-medium text-surface-500">
                                                {resolveVoucherServiceDate(v.startTime, v.approvedAt).substring(5) || v.approvedAt?.substring(5) || ''}
                                            </p>
                                        </div>
                                        <div className="flex-1 min-w-0">
                                            <div className="flex items-center gap-2 mb-0.5">
                                                <p className="text-sm font-bold text-surface-900 dark:text-surface-100">
                                                    {v.beneficiaryName}
                                                </p>
                                                <span className="text-[10px] px-1.5 py-0.5 bg-surface-200 dark:bg-surface-700 text-surface-600 dark:text-surface-300 rounded">
                                                    {v.providerName || '제공인력 없음'}
                                                </span>
                                            </div>
                                            <p className="text-xs text-surface-500">
                                                <span className={isCancelledVoucherPayment(v.paymentType) ? 'text-red-500 font-medium' : 'text-emerald-600 dark:text-emerald-400 font-medium'}>
                                                    {v.paymentType || '결제'}
                                                </span>
                                                <span className="mx-1.5">·</span>{v.serviceType}<span className="mx-1.5">·</span>{v.usedHours}시간
                                            </p>
                                        </div>
                                    </div>
                                    <div className="flex sm:flex-col items-center sm:items-end justify-between sm:justify-center pl-16 sm:pl-0 shrink-0">
                                        <span className={`text-sm font-bold ${isCancelledVoucherPayment(v.paymentType) ? 'text-red-500 line-through' : 'text-primary-600 dark:text-primary-400'}`}>
                                            {v.amount.toLocaleString()}원
                                        </span>
                                    </div>
                                </div>
                            ))}
                        </div>

                        {/* 페이지네이션 컨트롤 */}
                        {totalPages > 1 && (
                            <div className="flex items-center justify-center gap-1 pt-4 border-t border-surface-100 dark:border-surface-800">
                                <button 
                                    onClick={() => setCurrentPage(prev => Math.max(1, prev - 1))}
                                    disabled={currentPage === 1}
                                    className="p-1.5 rounded-lg text-surface-500 hover:bg-surface-100 dark:hover:bg-surface-800 disabled:opacity-30 transition-colors"
                                >
                                    <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
                                        <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 19.5L8.25 12l7.5-7.5" />
                                    </svg>
                                </button>
                                
                                {pageNumbers.map(num => (
                                    <button
                                        key={num}
                                        onClick={() => setCurrentPage(num)}
                                        className={`w-8 h-8 rounded-lg text-sm font-bold transition-colors ${
                                            currentPage === num
                                                ? 'bg-primary-500 text-white shadow-sm'
                                                : 'text-surface-600 dark:text-surface-300 hover:bg-surface-100 dark:hover:bg-surface-800'
                                        }`}
                                    >
                                        {num}
                                    </button>
                                ))}

                                <button 
                                    onClick={() => setCurrentPage(prev => Math.min(totalPages, prev + 1))}
                                    disabled={currentPage === totalPages}
                                    className="p-1.5 rounded-lg text-surface-500 hover:bg-surface-100 dark:hover:bg-surface-800 disabled:opacity-30 transition-colors"
                                >
                                    <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
                                        <path strokeLinecap="round" strokeLinejoin="round" d="M8.25 4.5l7.5 7.5-7.5 7.5" />
                                    </svg>
                                </button>
                            </div>
                        )}
                    </div>
                )}
            </div>
        </div>
    );
}
