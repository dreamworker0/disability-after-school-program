import React, { useState, useRef, useEffect, useMemo } from 'react';
import { format, parseISO } from 'date-fns';
import { Printer, FileSpreadsheet } from 'lucide-react';
import type { Beneficiary } from '../../../types/beneficiary';

interface Props {
  month: Date;                        // 데이터가 로드된 기준 월
  onMonthChange: (date: Date) => void; // 달력에서 월 선택 시 즉시 적용(페칭)
  activeClients: Beneficiary[];
  selectedClient: string;
  setSelectedClient: (id: string) => void;
  groups: string[];
  selectedGroup: string;
  setSelectedGroup: (group: string) => void;
  templates: { id: string, name: string }[];
  selectedTemplate: string;
  setSelectedTemplate: (templateId: string) => void;
  onBulkUpload?: () => void;
}

export default function MonthlyActivityReportHeader({
  month,
  onMonthChange,
  activeClients,
  selectedClient,
  setSelectedClient,
  groups,
  selectedGroup,
  setSelectedGroup,
  templates,
  selectedTemplate,
  setSelectedTemplate,
  onBulkUpload
}: Props) {
  const [searchTerm, setSearchTerm] = useState('');
  const [showDropdown, setShowDropdown] = useState(false);
  const [selectedIndex, setSelectedIndex] = useState(-1);
  const dropdownRef = useRef<HTMLDivElement>(null);

  const filteredClients = useMemo(() => {
    if (!searchTerm.trim()) return activeClients;
    return activeClients.filter(c => c.name.includes(searchTerm.trim()));
  }, [activeClients, searchTerm]);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setShowDropdown(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const [prevSelectedClient, setPrevSelectedClient] = useState(selectedClient);

  if (selectedClient !== prevSelectedClient) {
    setPrevSelectedClient(selectedClient);
    const client = activeClients.find(b => b.id === selectedClient);
    setSearchTerm(client ? client.name : '');
    setSelectedIndex(-1);
  }

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!showDropdown && e.key === 'ArrowDown') {
      setShowDropdown(true);
      return;
    }
    if (!showDropdown) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIndex(prev => (prev < filteredClients.length - 1 ? prev + 1 : prev));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIndex(prev => (prev > 0 ? prev - 1 : -1));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (selectedIndex >= 0 && selectedIndex < filteredClients.length) {
        const client = filteredClients[selectedIndex];
        setSelectedClient(client.id);
        setSearchTerm(client.name);
        setShowDropdown(false);
        setSelectedIndex(-1);
      }
    } else if (e.key === 'Escape') {
      setShowDropdown(false);
      setSelectedIndex(-1);
    }
  };

  return (
    <>
      <div className="mb-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 print:hidden">
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl font-bold text-surface-900 dark:text-white flex items-center gap-2">
            <Printer className="w-6 h-6 text-primary-500" />
            활동 기록지
          </h1>
          <p className="text-surface-500 text-sm">월별 활동기록지를 검수하고 출력합니다.</p>
        </div>
        {onBulkUpload && (
          <button
            type="button"
            onClick={onBulkUpload}
            className="btn btn-outline shadow-sm flex-shrink-0 self-start sm:self-auto"
          >
            <FileSpreadsheet className="w-4 h-4 mr-2" />
            실제기록 일괄 업로드
          </button>
        )}
      </div>

      <div className="print:hidden flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 bg-white dark:bg-surface-900 p-4 rounded-xl shadow-sm border border-surface-200 dark:border-surface-800">
        <div className="flex flex-wrap items-center gap-3 sm:gap-4 w-full sm:w-auto">
          <input
            type="month"
            aria-label="조회할 월 선택"
            value={format(month, 'yyyy-MM')}
            onClick={(e) => {
              // 기본 동작은 아이콘을 눌러야만 달력 패널이 열림 — 텍스트 클릭에도 열리게
              try {
                e.currentTarget.showPicker();
              } catch {
                // 미지원 브라우저는 기본 동작(세그먼트 편집) 유지
              }
            }}
            onChange={(e) => {
              if (e.target.value) {
                onMonthChange(parseISO(`${e.target.value}-01`));
              }
            }}
            className="input w-auto text-lg font-bold [color-scheme:light] dark:[color-scheme:dark] cursor-pointer"
          />

          <select
            value={selectedGroup}
            onChange={(e) => {
              setSelectedGroup(e.target.value);
              setSelectedClient('');
            }}
            className="input-field flex-1 sm:flex-none min-w-0 px-3 py-2 bg-surface-50 hover:bg-surface-100 dark:bg-surface-800 dark:hover:bg-surface-700/50 border border-surface-200 dark:border-surface-700 rounded-xl text-surface-900 dark:text-surface-100 transition-colors focus:ring-2 focus:ring-primary-500 focus:border-primary-500 [color-scheme:light] dark:[color-scheme:dark]"
          >
            <option value="all" className="bg-white dark:bg-surface-800">모든 반</option>
            {groups.map(g => (
              <option key={g} value={g} className="bg-white dark:bg-surface-800">{g}</option>
            ))}
          </select>

          <select
            value={selectedTemplate}
            onChange={(e) => {
              setSelectedTemplate(e.target.value);
              setSelectedClient('');
            }}
            className="input-field flex-1 sm:flex-none min-w-0 px-3 py-2 sm:max-w-[200px] truncate bg-surface-50 hover:bg-surface-100 dark:bg-surface-800 dark:hover:bg-surface-700/50 border border-surface-200 dark:border-surface-700 rounded-xl text-surface-900 dark:text-surface-100 transition-colors focus:ring-2 focus:ring-primary-500 focus:border-primary-500 [color-scheme:light] dark:[color-scheme:dark]"
          >
            <option value="all" className="bg-white dark:bg-surface-800">모든 하루계획틀</option>
            {templates.map(t => (
              <option key={t.id} value={t.id} className="bg-white dark:bg-surface-800">{t.name}</option>
            ))}
          </select>

          <div className="relative w-full sm:w-48" ref={dropdownRef}>
            <input
              type="text"
              placeholder="이용자 선택..."
              value={searchTerm}
              onChange={(e) => {
                setSearchTerm(e.target.value);
                setShowDropdown(true);
                if (selectedClient) setSelectedClient('');
              }}
              onFocus={() => setShowDropdown(true)}
              onKeyDown={handleKeyDown}
              className="input-field w-full px-4 py-2 bg-surface-50 hover:bg-surface-100 dark:bg-surface-800 dark:hover:bg-surface-700/50 border border-surface-200 dark:border-surface-700 rounded-xl text-surface-900 dark:text-surface-100 transition-colors focus:ring-2 focus:ring-primary-500 focus:border-primary-500"
            />
            {showDropdown && filteredClients.length > 0 && (
              <div className="absolute z-50 w-full mt-1 bg-white dark:bg-surface-800 border border-surface-200 dark:border-surface-700 rounded-xl shadow-lg max-h-60 overflow-y-auto">
                <ul className="py-1" role="listbox">
                  {filteredClients.map((c, index) => (
                    <li
                      key={c.id}
                      role="option"
                      aria-selected={selectedIndex === index}
                      onClick={() => {
                        setSelectedClient(c.id);
                        setSearchTerm(c.name);
                        setShowDropdown(false);
                        setSelectedIndex(-1);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setSelectedClient(c.id);
                          setSearchTerm(c.name);
                          setShowDropdown(false);
                          setSelectedIndex(-1);
                        }
                      }}
                      className={`px-4 py-2 cursor-pointer text-sm transition-colors flex items-center gap-1.5 ${
                        selectedIndex === index
                          ? 'bg-primary-50 dark:bg-primary-900/30 text-primary-900 dark:text-primary-100'
                          : 'hover:bg-surface-50 dark:hover:bg-surface-700 text-surface-900 dark:text-surface-100'
                      }`}
                    >
                      {c.name}
                      {!c.isActive && (
                        <span className="px-1.5 py-0.5 rounded text-[10px] font-medium bg-surface-200 dark:bg-surface-600 text-surface-600 dark:text-surface-300">탈퇴</span>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </div>
      </div>
    </>
  );
}
