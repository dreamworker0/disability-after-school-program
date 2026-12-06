import React, { useState, useRef, useEffect } from 'react';
import { ChevronDown, Search, Check } from 'lucide-react';

interface Option {
    id: string;
    name: string;
}

interface Props {
    options: Option[];
    value: string;
    onChange: (value: string) => void;
    placeholder?: string;
    allOptionLabel?: string;
}

export default function SearchableOrgSelect({
    options,
    value,
    onChange,
    placeholder = '기관명 검색...',
    allOptionLabel = '전체 기관 통계'
}: Props) {
    const [isOpen, setIsOpen] = useState(false);
    const [searchTerm, setSearchTerm] = useState('');
    const wrapperRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        function handleClickOutside(event: MouseEvent) {
            if (wrapperRef.current && !wrapperRef.current.contains(event.target as Node)) {
                setIsOpen(false);
            }
        }
        document.addEventListener('mousedown', handleClickOutside);
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, []);

    // options에 "전체 기관"을 기본값으로 추가
    const allOptions = [{ id: 'ALL', name: allOptionLabel }, ...options];
    
    // 검색어로 필터링
    const filteredOptions = allOptions.filter(opt => 
        opt.name.toLowerCase().includes(searchTerm.toLowerCase())
    );

    const selectedOption = allOptions.find(opt => opt.id === value) || allOptions[0];

    return (
        <div className="relative w-full sm:w-64" ref={wrapperRef}>
            <button
                type="button"
                className="w-full flex items-center justify-between p-1.5 px-3 text-sm font-medium rounded-lg border border-surface-200 dark:border-surface-600 bg-white dark:bg-surface-800 text-surface-900 dark:text-surface-100 outline-none focus:ring-2 focus:ring-primary-500 transition-colors"
                onClick={() => setIsOpen(!isOpen)}
            >
                <span className="truncate pr-2">{selectedOption?.name}</span>
                <ChevronDown className={`w-4 h-4 shrink-0 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
            </button>

            {isOpen && (
                <div className="absolute z-50 w-full mt-1 bg-white dark:bg-surface-800 border border-surface-200 dark:border-surface-600 rounded-lg shadow-lg overflow-hidden flex flex-col max-h-72">
                    <div className="p-2 border-b border-surface-100 dark:border-surface-700 flex items-center gap-2 bg-surface-50 dark:bg-surface-800/50">
                        <Search className="w-4 h-4 text-surface-400 shrink-0" />
                        <input
                            type="text"
                            className="w-full bg-transparent text-sm outline-none text-surface-900 dark:text-surface-100 placeholder-surface-400"
                            placeholder={placeholder}
                            value={searchTerm}
                            onChange={(e) => setSearchTerm(e.target.value)}
                            onClick={(e) => e.stopPropagation()}
                            autoFocus
                        />
                    </div>
                    <div className="overflow-y-auto">
                        {filteredOptions.length > 0 ? (
                            filteredOptions.map((opt) => (
                                <button
                                    key={opt.id}
                                    type="button"
                                    className={`w-full text-left px-3 py-2 text-sm flex items-center justify-between hover:bg-surface-100 dark:hover:bg-surface-700 transition-colors ${value === opt.id ? 'bg-primary-50 dark:bg-primary-900/20 text-primary-600 dark:text-primary-400 font-semibold' : 'text-surface-700 dark:text-surface-200'}`}
                                    onClick={() => {
                                        onChange(opt.id);
                                        setIsOpen(false);
                                        setSearchTerm('');
                                    }}
                                >
                                    <span className="truncate">{opt.name}</span>
                                    {value === opt.id && <Check className="w-4 h-4 shrink-0" />}
                                </button>
                            ))
                        ) : (
                            <div className="px-3 py-6 text-sm text-center text-surface-500 dark:text-surface-400">
                                검색 결과가 없습니다.
                            </div>
                        )}
                    </div>
                </div>
            )}
        </div>
    );
}
