/**
 * VoucherUploadTab — 바우처 결제 데이터 조회 및 엑셀 업로드
 * 모듈화를 통해 비즈니스 로직과 UI 컴포넌트를 분리했습니다.
 */
import { useState } from 'react';
import { CreditCard, Upload } from 'lucide-react';
import { useVoucherUpload } from '../../hooks/useVoucherUpload';

import VoucherAllTimeStats from './VoucherUpload/VoucherAllTimeStats';
import VoucherDashboardWidgets from './VoucherUpload/VoucherDashboardWidgets';
import VoucherSearchFilter from './VoucherUpload/VoucherSearchFilter';
import VoucherListTable from './VoucherUpload/VoucherListTable';
import VoucherUploadModal from './VoucherUpload/VoucherUploadModal';

export default function VoucherUploadTab() {
    const {
        orgId,
        userData,
        monthOptions,
        selectedMonth,
        setSelectedMonth,
        searchName,
        setSearchName,
        currentPage,
        setCurrentPage,
        savedList,
        filteredList,
        loadingSaved,
        allTimeStats,
        totalBeneficiariesCount,
        uniqueBeneficiaryNames,

        deleting,
        executeDeleteMonth,
        fetchSaved,
        refreshAllTimeStats
    } = useVoucherUpload();

    const [isUploadModalOpen, setIsUploadModalOpen] = useState(false);

    return (
        <div className="w-full mx-auto animate-fade-in space-y-6">
            {/* 상단 헤더 영역 */}
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 relative">
                <div className="sm:w-1/3">
                    <h1 className="text-2xl font-bold text-surface-900 dark:text-surface-50 flex items-center gap-2">
                        <CreditCard className="w-6 h-6 text-primary-500" />
                        바우처 결제 데이터
                    </h1>
                    <p className="text-sm text-surface-500 dark:text-surface-400 mt-1">결제 승인 내역을 확인하고 전체 현황을 관리합니다.</p>
                </div>
                
                <div className="flex gap-2 w-full sm:w-auto">
                    <button 
                        onClick={() => setIsUploadModalOpen(true)}
                        className="btn btn-primary w-full sm:w-auto shadow-sm"
                    >
                        <Upload className="w-4 h-4 mr-2" />
                        데이터 일괄 업로드
                    </button>
                </div>
            </div>

            {/* 전체 누적 통계 배너 */}
            <VoucherAllTimeStats allTimeStats={allTimeStats} />

            {/* 필터 및 검색 컨트롤 */}
            <VoucherSearchFilter
                monthOptions={monthOptions}
                selectedMonth={selectedMonth}
                setSelectedMonth={setSelectedMonth}
                searchName={searchName}
                setSearchName={setSearchName}
                uniqueBeneficiaryNames={uniqueBeneficiaryNames}
                onDeleteMonth={executeDeleteMonth}
                loadingSaved={loadingSaved}
                savedListLength={savedList.length}
                deleting={deleting}
            />

            {/* 대시보드 위젯 */}
            <VoucherDashboardWidgets 
                filteredList={filteredList} 
                totalBeneficiariesCount={totalBeneficiariesCount} 
            />

            {/* 내역 목록 테이블 */}
            <VoucherListTable
                loadingSaved={loadingSaved}
                filteredList={filteredList}
                searchName={searchName}
                selectedMonth={selectedMonth}
                currentPage={currentPage}
                setCurrentPage={setCurrentPage}
            />

            {/* 일괄 업로드 모달 */}
            {isUploadModalOpen && (
                <VoucherUploadModal
                    orgId={orgId}
                    userData={userData}
                    monthOptions={monthOptions}
                    onUploadSuccess={(targetYearMonth) => {
                        setSelectedMonth(targetYearMonth);
                        fetchSaved(targetYearMonth);
                        refreshAllTimeStats();
                    }}
                    onClose={() => setIsUploadModalOpen(false)}
                />
            )}
        </div>
    );
}
