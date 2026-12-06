import React, { useMemo } from 'react';
import { format } from 'date-fns';
import { FileText } from 'lucide-react';
import type { ActivityPlan } from '../../types/activityPlan';
import type { ActivityRecord } from '../../types/activityRecord';
import type { Beneficiary } from '../../types/beneficiary';
import { isTerminatedBeforeDate } from '../../lib/beneficiaryPeriod';

export interface StaffPopoverInfo {
  anchor: { top: number; left: number };
  dateStr: string;
  clientId: string;
}

interface ActivityCalendarCellProps {
  day: Date;
  isCurrentMonth: boolean;
  isToday: boolean;
  dateStr: string;
  dayPlans: ActivityPlan[];
  dayRecords: ActivityRecord[];
  isHoliday: boolean;
  holidayName?: string;
  activeClients: Beneficiary[];
  filterTypes: string[];
  orgSettings: { excludeWeekends: boolean; excludeHolidays: boolean; };
  dynamicSlots: string[];
  getUserGroup: (clientId: string) => string | undefined;
  openModal: (dateStr: string, clientId: string) => void;
  handleCellClick: (e: React.MouseEvent<HTMLDivElement>, dateStr: string) => void;
  onStaffRecordClick?: (info: StaffPopoverInfo) => void;
}

function ActivityCalendarCell({
  day,
  isCurrentMonth,
  isToday,
  dateStr,
  dayPlans,
  dayRecords,
  isHoliday,
  holidayName,
  activeClients,
  filterTypes,
  orgSettings,
  dynamicSlots,
  getUserGroup,
  openModal,
  handleCellClick,
  onStaffRecordClick,
}: ActivityCalendarCellProps) {
  const dayClientsData = useMemo(() => {
    // 종결일자가 지난 날짜에는 해당 당사자를 그 날 셀에서 제외한다(종결일 당일까지는 입력 가능).
    return activeClients.filter(ben => !isTerminatedBeforeDate(ben, dateStr)).map(ben => {
      let completedCount = 0;
      let totalWithPlan = 0;
      const userGroup = getUserGroup(ben.id);
      
      const consumedIds = new Set<string>();
      dynamicSlots.forEach(slot => {
        const record = dayRecords.find(r => r.timeSlot === slot && r.status !== 'hidden' && r.beneficiaryId === ben.id);
        const personalPlan = dayPlans.find(p => p.timeSlot === slot && p.clientId === ben.id);
        const groupPlan = dayPlans.find(p => p.timeSlot === slot && p.group === userGroup && !p.clientId);

        if (record?.id) consumedIds.add(record.id);
        const hasHiddenRecord = dayRecords.some(r => r.timeSlot === slot && r.status === 'hidden' && r.beneficiaryId === ben.id);
        if (record || ((personalPlan || groupPlan) && !hasHiddenRecord)) {
          totalWithPlan++;
        }
        if (record?.status === 'completed') {
          completedCount++;
        }
      });

      // 템플릿 슬롯에 잡히지 않은 추가 기록(삽입/분할 조각)도 카운트
      dayRecords.forEach(r => {
        if (r.beneficiaryId !== ben.id || r.status === 'hidden' || r.timeSlot === '기타') return;
        if (r.id && consumedIds.has(r.id)) return;
        totalWithPlan++;
        if (r.status === 'completed') completedCount++;
      });

      const hasPersonalRecord = dayRecords.some(r => r.beneficiaryId === ben.id && r.status !== 'hidden');
      // 결석은 확인 대상이 아니므로 '미확인'에서 제외한다
      const hasPendingReview = dayRecords.some(r => r.beneficiaryId === ben.id && r.status !== 'hidden' && r.status !== 'completed' && r.status !== 'absent');
      const hasAbsent = dayRecords.some(r => r.beneficiaryId === ben.id && r.status === 'absent');
      // 직원이 제출한 기록이 있으면 (completed 포함) 팝오버 표시
      const hasStaffRecord = dayRecords.some(
        r => r.beneficiaryId === ben.id && r.status !== 'hidden' && (r.status !== 'completed' || !r.timeSlot)
      );

      const isChanged = completedCount > 0;
      const isUnrecorded = !isChanged && !hasAbsent && totalWithPlan > 0;
      const hasNoPlan = totalWithPlan === 0 && !hasPersonalRecord;

      return { ben, isChanged, completedCount, totalWithPlan, hasPersonalRecord, isUnrecorded, hasPendingReview, hasAbsent, hasStaffRecord, hasNoPlan };
    }).filter(({ isChanged, isUnrecorded, hasPendingReview, hasNoPlan }) => {
      // 특정 상태 필터(기록완료/미기록/미확인) 활성 시, 계획 없는 이용자는 제외
      if (hasNoPlan && !filterTypes.includes('all')) return false;

      if (!filterTypes.includes('all')) {
        const matchesCompleted = isChanged && filterTypes.includes('completed');
        const matchesUnrecorded = isUnrecorded && filterTypes.includes('unrecorded');
        const matchesPending = hasPendingReview && filterTypes.includes('pending_review');
        
        if (!matchesCompleted && !matchesUnrecorded && !matchesPending) {
          return false;
        }
      }
      return true;
    });
  }, [activeClients, dateStr, dayPlans, dayRecords, dynamicSlots, filterTypes, getUserGroup]);

  return (
    <div
      role="button"
      tabIndex={isCurrentMonth && !(orgSettings.excludeHolidays && isHoliday) ? 0 : -1}
      aria-label={`${dateStr} 활동 기록 추가`}
      onClick={(e) => {
        if (!isCurrentMonth) return;
        if (orgSettings.excludeHolidays && isHoliday) return;
        handleCellClick(e, dateStr);
      }}
      onKeyDown={(e) => {
        if (e.key !== 'Enter' && e.key !== ' ') return;
        if (!isCurrentMonth) return;
        if (orgSettings.excludeHolidays && isHoliday) return;
        e.preventDefault();
        handleCellClick(e as unknown as React.MouseEvent<HTMLDivElement>, dateStr);
      }}
      className={`
        min-h-[100px] p-2 transition-all duration-200 relative group
        ${!isCurrentMonth 
          ? 'bg-surface-50/50 dark:bg-surface-900/50 opacity-50' 
          : orgSettings.excludeHolidays && isHoliday
            ? 'bg-white dark:bg-surface-900'
            : 'bg-white dark:bg-surface-900 hover:bg-surface-50 dark:hover:bg-surface-800/50 cursor-pointer'}
      `}
    >
      <div className="flex justify-between items-center mb-1.5">
        <span className={`
          text-sm font-medium w-7 h-7 flex items-center justify-center rounded-full
          ${isToday 
            ? (isHoliday || day.getDay() === 0 ? 'bg-red-500 text-white shadow-sm' : 'bg-primary-500 text-white shadow-sm')
            : isHoliday || day.getDay() === 0 ? 'text-red-500' : 
            day.getDay() === 6 ? 'text-blue-500' : 
            'text-surface-700 dark:text-surface-300'
          }
          ${!isCurrentMonth && !isToday ? 'opacity-40' : dayClientsData.length === 0 && !isToday ? 'opacity-60' : ''}
        `} title={isHoliday ? holidayName : undefined}>
          {format(day, 'd')}
        </span>
        {isCurrentMonth && dayClientsData.length > 0 && !(orgSettings.excludeHolidays && isHoliday) && (
          <span className="text-[10px] text-surface-400 dark:text-surface-500 font-medium">
            {dayClientsData.length}명
          </span>
        )}
      </div>

      <div className="flex flex-wrap gap-1">
        {isCurrentMonth && !(orgSettings.excludeHolidays && isHoliday) && dayClientsData.map(({ ben, isChanged, completedCount, totalWithPlan, hasPendingReview, hasAbsent, hasStaffRecord, hasNoPlan }) => {
          let bgColor: string;
          if (hasNoPlan) {
            bgColor = 'bg-surface-50/50 text-surface-400 border-dashed border-surface-300 dark:bg-surface-800/20 dark:text-surface-500 dark:border-surface-600/50 hover:bg-surface-100 dark:hover:bg-surface-700/30';
          } else if (hasPendingReview) {
            bgColor = 'bg-amber-50 text-amber-700 border-amber-300 dark:bg-amber-900/20 dark:text-amber-400 dark:border-amber-700/60 hover:bg-amber-100 dark:hover:bg-amber-900/40';
          } else if (hasAbsent) {
            bgColor = 'bg-surface-100 text-surface-500 border-surface-300 dark:bg-surface-800 dark:text-surface-400 dark:border-surface-600 hover:bg-surface-200 dark:hover:bg-surface-700';
          } else if (isChanged) {
            bgColor = 'bg-emerald-100 text-emerald-700 border-emerald-200 dark:bg-emerald-900/30 dark:text-emerald-400 dark:border-emerald-800/50 hover:bg-emerald-200 dark:hover:bg-emerald-900/50';
          } else {
            bgColor = 'bg-surface-100 text-surface-600 border-surface-200 dark:bg-surface-800 dark:text-surface-400 dark:border-surface-700 hover:bg-surface-200 dark:hover:bg-surface-700';
          }

          const hasNote = dayRecords.some(r => r.beneficiaryId === ben.id && r.activityNote && r.activityNote.trim().length > 0);

          return (
            <button
              key={ben.id}
              onClick={(e) => {
                e.stopPropagation();
                if (hasStaffRecord && onStaffRecordClick) {
                  // 직원 기록 있음 → 팝오버 (completed어도 표시)
                  const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
                  onStaffRecordClick({
                    anchor: {
                      top: rect.bottom + window.scrollY + 6,
                      left: rect.left + window.scrollX,
                    },
                    dateStr,
                    clientId: ben.id,
                  });
                } else {
                  openModal(dateStr, ben.id);
                }
              }}
              className={`text-[10px] px-2 py-1 rounded border font-medium cursor-pointer transition-colors flex items-center justify-center w-full sm:w-auto ${bgColor}`}
              title={`${ben.name}${hasNoPlan ? ' — 오늘 계획 없음 (클릭하여 임시 기록)' : ` — ${completedCount}/${totalWithPlan} 슬롯 완료`}${hasNote ? ' (특이사항 있음)' : ''}${hasPendingReview ? ' ⚠ 미확인 기록 있음 (클릭하여 직원 기록 보기)' : ''}${hasAbsent ? ' (결석 — 클릭하여 사유 보기)' : ''}`}
            >
              <div className="flex items-center gap-0.5 whitespace-nowrap">
                {ben.name}
                {hasPendingReview && (
                  <span className="inline-block w-1.5 h-1.5 rounded-full bg-amber-500 ml-0.5 shrink-0" title="미확인 기록 있음" />
                )}
                {hasAbsent && (
                  <span className="shrink-0 ml-0.5 px-1 rounded bg-surface-300 text-surface-700 dark:bg-surface-600 dark:text-surface-200 text-[9px] font-bold leading-tight" title="결석">결</span>
                )}
                {!hasPendingReview && !hasAbsent && hasNote && <FileText className="w-2.5 h-2.5" />}
              </div>
            </button>
          );
        })}
      </div>

      {isCurrentMonth && dayPlans.length === 0 && dayRecords.length === 0 && !(orgSettings.excludeHolidays && isHoliday) && (
        <div className="text-[11px] font-medium text-surface-400 dark:text-surface-500 text-center mt-1 py-1.5 bg-surface-50 dark:bg-surface-800/50 rounded-md border border-surface-200 dark:border-surface-700/50">
          활동계획 없음
        </div>
      )}
    </div>
  );
}

function areEqual(prevProps: ActivityCalendarCellProps, nextProps: ActivityCalendarCellProps) {
  if (
    prevProps.isCurrentMonth !== nextProps.isCurrentMonth ||
    prevProps.isToday !== nextProps.isToday ||
    prevProps.dateStr !== nextProps.dateStr ||
    prevProps.isHoliday !== nextProps.isHoliday ||
    prevProps.holidayName !== nextProps.holidayName
  ) {
    return false;
  }

  if (
    prevProps.orgSettings.excludeHolidays !== nextProps.orgSettings.excludeHolidays ||
    prevProps.orgSettings.excludeWeekends !== nextProps.orgSettings.excludeWeekends
  ) {
    return false;
  }

  if (prevProps.filterTypes.join(',') !== nextProps.filterTypes.join(',')) {
    return false;
  }

  if (prevProps.dynamicSlots.join(',') !== nextProps.dynamicSlots.join(',')) {
    return false;
  }

  if (prevProps.activeClients.map(c => c.id).join(',') !== nextProps.activeClients.map(c => c.id).join(',')) {
    return false;
  }

  const prevRecordsHash = prevProps.dayRecords.map(r => `${r.id}_${r.status}_${r.timeSlot}`).join(',');
  const nextRecordsHash = nextProps.dayRecords.map(r => `${r.id}_${r.status}_${r.timeSlot}`).join(',');
  if (prevRecordsHash !== nextRecordsHash) return false;

  const prevPlansHash = prevProps.dayPlans.map(p => p.id).join(',');
  const nextPlansHash = nextProps.dayPlans.map(p => p.id).join(',');
  if (prevPlansHash !== nextPlansHash) return false;

  return true;
}

export default React.memo(ActivityCalendarCell, areEqual);
