import React, { useMemo, useState, useRef, useEffect } from 'react';
import { Edit2, ChevronDown } from 'lucide-react';
import type { ActivityRecord } from '../../../../types/activityRecord';
import type { ActivityPlan } from '../../../../types/activityPlan';
import type { User as AppUser } from '../../../../types/user';

interface Props {
  records: ActivityRecord[];
  plans: ActivityPlan[];
  selectedDate: string;
  selectedClient: string;
  employees: AppUser[];
  handleSubstituteStaffChange: (record: ActivityRecord | undefined, patch: { substituteStaffId?: string; substituteStaffName?: string; substituteStaffNameOverride?: string }) => void;
}

export function ActivitySubstituteStaffSection({
  records,
  plans,
  selectedDate,
  selectedClient,
  employees,
  handleSubstituteStaffChange
}: Props) {
  const [isOpen, setIsOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  const { dailyNoteRecord, dailyNotePlan } = useMemo(() => {
    return {
      dailyNoteRecord: records.find(r => r.date === selectedDate && r.timeSlot === '기타' && r.beneficiaryId === selectedClient),
      dailyNotePlan: plans.find(p => p.date === selectedDate && p.timeSlot === '기타' && p.clientId === selectedClient)
    };
  }, [records, plans, selectedDate, selectedClient]);

  // 외부 클릭 시 드롭다운 닫기
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, []);

  // 선택된 대체인력 ID 파싱
  const selectedIds = useMemo(() => {
    const rawIds = dailyNoteRecord?.substituteStaffId || dailyNotePlan?.substituteStaffUid || '';
    return rawIds ? rawIds.split(',').map(id => id.trim()).filter(Boolean) : [];
  }, [dailyNoteRecord, dailyNotePlan]);

  // 미등록 담당자명(퇴사자 등) 자유입력 — 키 입력마다 저장하지 않도록 로컬 state로 관리하고 onBlur에 저장
  const savedOverride = dailyNoteRecord?.substituteStaffNameOverride || '';
  const [overrideValue, setOverrideValue] = useState(savedOverride);
  useEffect(() => {
    setOverrideValue(savedOverride);
  }, [savedOverride]);

  const handleOverrideBlur = () => {
    const next = overrideValue.trim();
    if (next === savedOverride.trim()) return;
    handleSubstituteStaffChange(dailyNoteRecord, { substituteStaffNameOverride: next });
  };

  // 선택된 대체인력의 이름 나열 (등록 직원 + 미등록 담당자명 합산)
  const selectedNamesDisplay = useMemo(() => {
    const rawNames = dailyNoteRecord?.substituteStaffName || dailyNotePlan?.substituteStaffName || '';
    const registered = rawNames ? rawNames.split(',').map(n => n.trim()).filter(Boolean) : [];
    return [...registered, savedOverride.trim()].filter(Boolean).join(', ');
  }, [dailyNoteRecord, dailyNotePlan, savedOverride]);

  const handleToggleStaff = (staffId: string) => {
    let nextIds: string[];
    if (selectedIds.includes(staffId)) {
      nextIds = selectedIds.filter(id => id !== staffId);
    } else {
      nextIds = [...selectedIds, staffId];
    }

    // 직원 이름 가져오기
    const nextNames = nextIds
      .map(id => {
        const emp = employees.find(e => e.id === id);
        return emp ? emp.name : '';
      })
      .filter(Boolean);

    const nextIdsStr = nextIds.join(', ');
    const nextNamesStr = nextNames.join(', ');

    handleSubstituteStaffChange(dailyNoteRecord, { substituteStaffId: nextIdsStr, substituteStaffName: nextNamesStr });
  };

  return (
    <div className="card bg-surface-50 dark:bg-surface-800/50 shadow-sm border border-surface-200 dark:border-surface-700 rounded-xl overflow-hidden mb-3">
      <div className="bg-surface-100/50 dark:bg-surface-700/30 border-b border-surface-200 dark:border-surface-700 px-3 py-2.5">
        <h3 className="font-bold text-surface-800 dark:text-surface-200 flex items-center gap-2">
          <Edit2 className="w-4 h-4" /> 일일 대체인력 설정
        </h3>
        <p className="text-xs text-surface-500 dark:text-surface-400 mt-1">
          이날 담당 직원이 휴가 등으로 인해 변경된 경우 대체인력을 선택해주세요. 대체인력을 선택하면 월별 활동기록지의 서비스 제공자 이름이 변경됩니다. (복수 선택 가능)
        </p>
      </div>
      <div className="p-3">
        <div className="relative" ref={dropdownRef}>
          {/* 트리거 버튼 */}
          <button
            type="button"
            onClick={() => setIsOpen(!isOpen)}
            className="w-full flex items-center justify-between input text-sm py-2 px-3 bg-white dark:bg-surface-900 border border-surface-300 dark:border-surface-600 rounded-lg text-left focus:outline-none focus:border-primary-500 transition-colors cursor-pointer min-h-[40px]"
            aria-haspopup="listbox"
            aria-expanded={isOpen}
          >
            <span className={`truncate ${selectedNamesDisplay ? 'text-surface-900 dark:text-surface-100 font-medium' : 'text-surface-400 dark:text-surface-500'}`}>
              {selectedNamesDisplay || '대체인력을 선택하지 않음 (기존 담당자 유지)'}
            </span>
            <ChevronDown className={`w-4 h-4 text-surface-400 transition-transform duration-200 shrink-0 ${isOpen ? 'rotate-180' : ''}`} />
          </button>

          {/* 드롭다운 레이어 */}
          {isOpen && (
            <div className="absolute z-50 mt-1.5 w-full bg-white dark:bg-surface-900 border border-surface-200 dark:border-surface-700 rounded-xl shadow-lg overflow-hidden animate-fade-in">
              <div className="max-h-60 overflow-y-auto divide-y divide-surface-100 dark:divide-surface-800">
                {employees.length === 0 ? (
                  <div className="p-3 text-sm text-surface-500 dark:text-surface-400 text-center">
                    등록된 직원이 없습니다.
                  </div>
                ) : (
                  employees.map(emp => {
                    const isChecked = selectedIds.includes(emp.id);
                    return (
                      <label
                        key={emp.id}
                        className="flex items-center justify-between px-3 py-3 hover:bg-surface-50 dark:hover:bg-surface-800 cursor-pointer min-h-[48px] transition-colors"
                      >
                        <span className="text-sm font-medium text-surface-700 dark:text-surface-200">
                          {emp.name}
                        </span>
                        <div className="flex items-center">
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={() => handleToggleStaff(emp.id)}
                            className="w-5 h-5 rounded border-surface-300 dark:border-surface-600 text-primary-600 focus:ring-primary-500 cursor-pointer"
                          />
                        </div>
                      </label>
                    );
                  })
                )}
              </div>
            </div>
          )}
        </div>

        {/* 미등록 담당자명(퇴사자 등) — 직원 목록에 없는 대체인력 이름을 직접 입력 */}
        <input
          type="text"
          value={overrideValue}
          onChange={(e) => setOverrideValue(e.target.value)}
          onBlur={handleOverrideBlur}
          placeholder="미등록 담당자명 (예: 퇴사 직원)"
          aria-label="미등록 담당자명 (퇴사 직원 등 직원 목록에 없는 대체인력)"
          title="직원 목록에 없는 대체인력(퇴사자·외부 인력 등)의 이름을 입력하면 월별 활동기록지 서비스제공자 칸에 함께 표시됩니다."
          className="w-full mt-2 text-sm py-2 px-3 rounded-lg border border-surface-300 dark:border-surface-600 bg-white dark:bg-surface-900 text-surface-900 dark:text-surface-100 placeholder:text-surface-400 dark:placeholder:text-surface-500 focus:outline-none focus:border-primary-500 transition-colors"
        />
      </div>
    </div>
  );
}

export default React.memo(ActivitySubstituteStaffSection);
