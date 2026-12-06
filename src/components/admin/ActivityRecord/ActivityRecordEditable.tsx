import React, { useMemo, useState } from 'react';
import type { ActivityRecord } from '../../../types/activityRecord';
import type { ActivityPlan } from '../../../types/activityPlan';
import type { Program } from '../../../types/program';
import type { User as AppUser } from '../../../types/user';

import ActivitySlotCard from './Editable/ActivitySlotCard';
import ActivityExtraSlotCard from './Editable/ActivityExtraSlotCard';
import ActivityRestoreSection from './Editable/ActivityRestoreSection';
import ActivityDailyNoteSection from './Editable/ActivityDailyNoteSection';
import ActivitySubstituteStaffSection from './Editable/ActivitySubstituteStaffSection';
import { ActivityStaffDailyRecord } from './ActivityStaffDailyRecord';
import { Plus, X as XIcon } from 'lucide-react';

interface ActivityRecordEditableProps {
  dynamicSlots: string[];
  hiddenSlots: string[];
  records: ActivityRecord[];
  plans: ActivityPlan[];
  selectedDate: string;
  selectedClient: string;
  clientGroup: string;
  getSlotDefaultTime: (slot: string) => { start: string; end: string };
  programs: Program[];
  editingSlot: string | null;
  setEditingSlot: React.Dispatch<React.SetStateAction<string | null>>;
  handleAddOrUpdate: (record: ActivityRecord | undefined, plan: ActivityPlan | undefined, timeSlot: string, field: string, value: string) => void;
  handleSlotDelete: (slot: string, record: ActivityRecord | undefined) => void;
  handleSlotRestore: (slot: string, record: ActivityRecord | undefined) => void;
  handleSubstituteStaffChange: (record: ActivityRecord | undefined, patch: { substituteStaffId?: string; substituteStaffName?: string; substituteStaffNameOverride?: string }) => void;
  employees: AppUser[];
  onAddCustomSlot?: (slotName: string, startTime: string, endTime: string) => Promise<void>;
}

export function ActivityRecordEditable({
  dynamicSlots,
  hiddenSlots,
  records,
  plans,
  selectedDate,
  selectedClient,
  clientGroup,
  getSlotDefaultTime,
  programs,
  editingSlot,
  setEditingSlot,
  handleAddOrUpdate,
  handleSlotDelete,
  handleSlotRestore,
  handleSubstituteStaffChange,
  employees,
  onAddCustomSlot
}: ActivityRecordEditableProps) {

  // 커스텀 시간대 추가 폼 상태
  const [showAddForm, setShowAddForm] = useState(false);
  const [customSlotName, setCustomSlotName] = useState('');
  const [customStartTime, setCustomStartTime] = useState('');
  const [customEndTime, setCustomEndTime] = useState('');
  const [isAddingSlot, setIsAddingSlot] = useState(false);

  const handleSubmitCustomSlot = async () => {
    if (!onAddCustomSlot) return;
    setIsAddingSlot(true);
    try {
      await onAddCustomSlot(customSlotName, customStartTime, customEndTime);
      setCustomSlotName('');
      setCustomStartTime('');
      setCustomEndTime('');
      setShowAddForm(false);
    } finally {
      setIsAddingSlot(false);
    }
  };

  // 렌더링에 필요한 아이템들을 수집하고 정렬
  const sortedItems = useMemo(() => {
    const items: { start: string; node: React.ReactNode }[] = [];

    // 템플릿 슬롯 카드
    dynamicSlots.forEach(slot => {
      if (hiddenSlots.includes(slot)) return;

      const record = records.find(r => r.date === selectedDate && r.timeSlot === slot && r.beneficiaryId === selectedClient);
      const plan = plans.find(p => p.date === selectedDate && p.timeSlot === slot && p.clientId === selectedClient);
      const groupPlan = plans.find(p => p.date === selectedDate && p.timeSlot === slot && p.group === clientGroup && !p.clientId);
      const defaultTime = getSlotDefaultTime(slot);

      const displayStartTime = record?.startTime || plan?.startTime || groupPlan?.startTime || defaultTime.start;

      items.push({
        start: displayStartTime,
        node: (
          <ActivitySlotCard
            key={`slot-${slot}`}
            slot={slot}
            record={record}
            plan={plan}
            groupPlan={groupPlan}
            programs={programs}
            editingSlot={editingSlot}
            setEditingSlot={setEditingSlot}
            handleAddOrUpdate={handleAddOrUpdate}
            handleSlotDelete={handleSlotDelete}
            defaultTime={defaultTime}
          />
        )
      });
    });

    // 추가 기록 카드
    const consumed = new Set<string>();
    dynamicSlots.forEach(slot => {
      const rec = records.find(r => r.date === selectedDate && r.timeSlot === slot && r.beneficiaryId === selectedClient);
      if (rec?.id) consumed.add(rec.id);
    });

    records
      // timeSlot 이 있는 기록만 "추가" 시간표 카드로 렌더한다. timeSlot 없는 기록은 직원 모바일
      // '하루 활동 기록'에서 저장된 하루 단위 기록(등하원/결석)이므로 '직원 기록' 영역에서 따로 표시.
      .filter(r => r.date === selectedDate && r.beneficiaryId === selectedClient && r.status !== 'hidden' && !!r.timeSlot && r.timeSlot !== '기타' && !!r.id && !consumed.has(r.id))
      .forEach(record => {
        const editKey = `__extra__${record.id}`;
        items.push({
          start: record.startTime || '',
          node: (
            <ActivityExtraSlotCard
              key={editKey}
              record={record}
              programs={programs}
              editingSlot={editingSlot}
              setEditingSlot={setEditingSlot}
              handleAddOrUpdate={handleAddOrUpdate}
              handleSlotDelete={handleSlotDelete}
            />
          )
        });
      });

    items.sort((a, b) => (a.start || '').localeCompare(b.start || ''));
    return items.map(it => it.node);
  }, [
    dynamicSlots, hiddenSlots, records, plans, selectedDate, selectedClient, clientGroup,
    getSlotDefaultTime, programs, editingSlot, setEditingSlot, handleAddOrUpdate, handleSlotDelete
  ]);

  return (
    <div className="space-y-4 animate-fade-in">
      {sortedItems}

      {/* 시간대 추가 버튼/폼 */}
      {onAddCustomSlot && (
        <div className="mb-3">
          {!showAddForm ? (
            <button
              type="button"
              onClick={() => setShowAddForm(true)}
              className="w-full flex items-center justify-center gap-1.5 py-2.5 px-4 text-sm font-semibold text-primary-600 dark:text-primary-400 bg-primary-50 dark:bg-primary-900/20 hover:bg-primary-100 dark:hover:bg-primary-900/30 border-2 border-dashed border-primary-300 dark:border-primary-700 rounded-xl transition-colors"
            >
              <Plus className="w-4 h-4" />
              시간대 추가
            </button>
          ) : (
            <div className="card bg-white dark:bg-surface-900 shadow-sm border border-primary-200 dark:border-primary-700 rounded-xl overflow-hidden p-3 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-sm font-bold text-surface-900 dark:text-surface-100">시간대 추가</span>
                <button
                  type="button"
                  onClick={() => setShowAddForm(false)}
                  aria-label="시간대 추가 취소"
                  className="p-1 text-surface-400 hover:text-surface-600 dark:hover:text-surface-300 transition-colors"
                >
                  <XIcon className="w-4 h-4" />
                </button>
              </div>
              <input
                type="text"
                placeholder="시간대 이름 (예: 오후3, 연장)"
                value={customSlotName}
                onChange={(e) => setCustomSlotName(e.target.value)}
                className="input text-sm py-1.5 px-3 w-full bg-white dark:bg-surface-800 border-surface-200 dark:border-surface-700 focus:ring-primary-500 focus:border-primary-500"
              />
              <div className="flex items-center gap-1.5">
                <input
                  type="time"
                  value={customStartTime}
                  onChange={(e) => setCustomStartTime(e.target.value)}
                  className="input text-sm py-1.5 px-2 flex-1 bg-white dark:bg-surface-800 border-surface-200 dark:border-surface-700 focus:ring-primary-500 focus:border-primary-500"
                />
                <span className="text-surface-400 font-medium shrink-0">~</span>
                <input
                  type="time"
                  value={customEndTime}
                  onChange={(e) => setCustomEndTime(e.target.value)}
                  className="input text-sm py-1.5 px-2 flex-1 bg-white dark:bg-surface-800 border-surface-200 dark:border-surface-700 focus:ring-primary-500 focus:border-primary-500"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowAddForm(false)}
                  className="btn btn-outline text-xs px-3 py-1.5"
                >
                  취소
                </button>
                <button
                  type="button"
                  onClick={handleSubmitCustomSlot}
                  disabled={isAddingSlot || !customSlotName.trim() || !customStartTime || !customEndTime}
                  className="btn btn-primary text-xs px-3 py-1.5 disabled:opacity-50"
                >
                  {isAddingSlot ? '추가 중...' : '추가'}
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* 삭제된 항목 복원 섹션 */}
      <ActivityRestoreSection
        hiddenSlots={hiddenSlots}
        dynamicSlots={dynamicSlots}
        records={records}
        selectedDate={selectedDate}
        selectedClient={selectedClient}
        handleSlotRestore={handleSlotRestore}
      />
      
      {/* 직원 모바일 '하루 활동 기록'(등하원/결석) — 슬롯에 잡히지 않는 하루 단위 기록 */}
      <ActivityStaffDailyRecord
        records={records}
        selectedDate={selectedDate}
        selectedClient={selectedClient}
      />

      {/* 일일 종합 특이사항 (결석/조퇴 등) 섹션 */}
      <ActivityDailyNoteSection
        records={records}
        plans={plans}
        selectedDate={selectedDate}
        selectedClient={selectedClient}
        handleAddOrUpdate={handleAddOrUpdate}
      />
      
      {/* 일일 대체인력 설정 섹션 */}
      <ActivitySubstituteStaffSection
        records={records}
        plans={plans}
        selectedDate={selectedDate}
        selectedClient={selectedClient}
        employees={employees}
        handleSubstituteStaffChange={handleSubstituteStaffChange}
      />
    </div>
  );
}
