import { useState, useRef, useEffect, useMemo, useId } from 'react';
import { formatYearMonth } from '../../../hooks/useVoucherUpload';
import ConfirmModal from '../../common/ConfirmModal';

interface VoucherSearchFilterProps {
    monthOptions: string[];
    selectedMonth: string;
    setSelectedMonth: (m: string) => void;
    searchName: string;
    setSearchName: (s: string) => void;
    uniqueBeneficiaryNames: string[];
    onDeleteMonth: () => void;
    loadingSaved: boolean;
    savedListLength: number;
    deleting: boolean;
}

export default function VoucherSearchFilter({
    monthOptions,
    selectedMonth,
    setSelectedMonth,
    searchName,
    setSearchName,
    uniqueBeneficiaryNames,
    onDeleteMonth,
    loadingSaved,
    savedListLength,
    deleting
}: VoucherSearchFilterProps) {
    const fieldId = useId();
    const [showAutocomplete, setShowAutocomplete] = useState(false);
    const [selectedIndex, setSelectedIndex] = useState(-1);
    const searchRef = useRef<HTMLDivElement>(null);
    const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);

    // 외부 클릭 시 자동완성 닫기
    useEffect(() => {
        function handleClickOutside(event: MouseEvent) {
            if (searchRef.current && !searchRef.current.contains(event.target as Node)) {
                setShowAutocomplete(false);
            }
        }
        document.addEventListener('mousedown', handleClickOutside);
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, []);

    // 자동완성 옵션 필터링
    const autocompleteOptions = useMemo(() => {
        if (!searchName.trim()) return uniqueBeneficiaryNames;
        return uniqueBeneficiaryNames.filter(name => name.includes(searchName.trim()));
    }, [searchName, uniqueBeneficiaryNames]);



    const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
        if (!showAutocomplete && e.key === 'ArrowDown') {
            setShowAutocomplete(true);
            return;
        }

        if (!showAutocomplete) return;

        if (e.key === 'ArrowDown') {
            e.preventDefault();
            setSelectedIndex(prev => (prev < autocompleteOptions.length - 1 ? prev + 1 : prev));
        } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            setSelectedIndex(prev => (prev > 0 ? prev - 1 : -1));
        } else if (e.key === 'Enter') {
            e.preventDefault();
            if (selectedIndex >= 0 && selectedIndex < autocompleteOptions.length) {
                setSearchName(autocompleteOptions[selectedIndex]);
                setShowAutocomplete(false);
                setSelectedIndex(-1);
            }
        } else if (e.key === 'Escape') {
            setShowAutocomplete(false);
            setSelectedIndex(-1);
        }
    };

    const handleDeleteMonth = () => {
        if (savedListLength === 0) return;
        setIsDeleteModalOpen(true);
    };

    const executeDelete = () => {
        setIsDeleteModalOpen(false);
        onDeleteMonth();
    };

    return (
        <div className="glass-card p-4 relative z-10">
            <div className="flex flex-col sm:flex-row gap-4 items-end">
                {/* 월 선택 */}
                <div className="flex-1 w-full">
                    <label htmlFor={`${fieldId}-month`} className="block text-xs font-semibold text-surface-500 mb-1.5">조회 월</label>
                    <select
                        id={`${fieldId}-month`}
                        value={selectedMonth}
                        onChange={e => setSelectedMonth(e.target.value)}
                        className="input text-sm w-full font-medium"
                    >
                        {monthOptions.map(m => (
                            <option key={m} value={m} className="dark:bg-surface-800 dark:text-surface-100">{formatYearMonth(m)}</option>
                        ))}
                    </select>
                </div>
                {/* 대상자명 검색 */}
                <div className="flex-1 w-full relative" ref={searchRef}>
                    <label htmlFor={`${fieldId}-search-name`} className="block text-xs font-semibold text-surface-500 mb-1.5">대상자명 검색</label>
                    <div className="relative">
                        <svg className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-surface-400" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-5.197-5.197m0 0A7.5 7.5 0 1 0 5.196 5.196a7.5 7.5 0 0 0 10.607 10.607Z" />
                        </svg>
                        <input
                            id={`${fieldId}-search-name`}
                            type="text"
                            placeholder="이름 입력..."
                            value={searchName}
                            onChange={e => {
                                setSearchName(e.target.value);
                                setShowAutocomplete(true);
                                setSelectedIndex(-1);
                            }}
                            onFocus={() => setShowAutocomplete(true)}
                            onKeyDown={handleKeyDown}
                            className="input text-sm pl-9 w-full focus:ring-2 focus:ring-primary-500"
                        />
                    </div>
                    {showAutocomplete && autocompleteOptions.length > 0 && (
                        <div className="absolute z-20 w-full mt-1 bg-white dark:bg-surface-800 border border-surface-200 dark:border-surface-700 rounded-xl shadow-lg max-h-60 overflow-y-auto custom-scrollbar">
                            <ul className="py-1">
                                {autocompleteOptions.map((name, index) => (
                                    <li key={name}>
                                        <button
                                            type="button"
                                            aria-label={`${name} 선택`}
                                            onClick={() => {
                                                setSearchName(name);
                                                setShowAutocomplete(false);
                                                setSelectedIndex(-1);
                                            }}
                                            className={`block w-full text-left px-4 py-2 cursor-pointer text-sm transition-colors ${
                                                selectedIndex === index
                                                    ? 'bg-primary-50 dark:bg-primary-900/30 text-primary-900 dark:text-primary-100'
                                                    : 'hover:bg-surface-50 dark:hover:bg-surface-700 text-surface-900 dark:text-surface-100'
                                            }`}
                                        >
                                            {name}
                                        </button>
                                    </li>
                                ))}
                            </ul>
                        </div>
                    )}
                </div>
                {/* 삭제 버튼 */}
                <div className="flex-none pb-0.5">
                    <button 
                        onClick={handleDeleteMonth}
                        disabled={loadingSaved || savedListLength === 0 || deleting}
                        className="btn-danger flex items-center justify-center gap-2 text-sm px-4 py-2 w-full sm:w-auto min-w-[140px]"
                    >
                        {deleting ? (
                            <div className="w-4 h-4 spinner border-red-200" />
                        ) : (
                            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
                                <path strokeLinecap="round" strokeLinejoin="round" d="M14.74 9l-.346 9m-4.788 0L9.26 9m9.968-3.21c.342.052.682.107 1.022.166m-1.022-.165L18.16 19.673a2.25 2.25 0 01-2.244 2.077H8.084a2.25 2.25 0 01-2.244-2.077L4.772 5.79m14.456 0a48.108 48.108 0 00-3.478-.397m-12 .562c.34-.059.68-.114 1.022-.165m0 0a48.11 48.11 0 013.478-.397m7.5 0v-.916c0-1.18-.91-2.164-2.09-2.201a51.964 51.964 0 00-3.32 0c-1.18.037-2.09 1.022-2.09 2.201v.916m7.5 0a48.667 48.667 0 00-7.5 0" />
                            </svg>
                        )}
                        {deleting ? '삭제 중...' : '해당 월 전체 삭제'}
                    </button>
                </div>
            </div>

            <ConfirmModal
                open={isDeleteModalOpen}
                title="결제 내역 전체 삭제"
                message={`${formatYearMonth(selectedMonth)} 결제 내역 ${savedListLength}건을 전체 삭제하시겠습니까?\n이 작업은 되돌릴 수 없습니다.`}
                confirmText="삭제"
                confirmColor="danger"
                onConfirm={executeDelete}
                onCancel={() => setIsDeleteModalOpen(false)}
            />
        </div>
    );
}
