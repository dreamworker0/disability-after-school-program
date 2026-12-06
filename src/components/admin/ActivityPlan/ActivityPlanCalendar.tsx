import { format, isSameMonth, isSameDay, parseISO } from 'date-fns';
import type { ActivityPlan } from '../../../types/activityPlan';
import type { ClassMatching } from '../../../types/classMatching';
import type { DailyPlanTemplate } from '../../../types/dailyPlanTemplate';
import { getSlotsForDate } from '../../../types/dailyPlanTemplate';
import type { Beneficiary } from '../../../types/beneficiary';
import type { BeneficiaryMonthlyActivity } from '../../../types/beneficiaryMonthlyActivity';
import ErrorBoundary from '../../common/ErrorBoundary';

interface ActivityPlanCalendarProps {
  currentMonth: Date;
  setCurrentMonth: (date: Date) => void;
  viewType: 'month' | 'week';
  setViewType: (view: 'month' | 'week') => void;
  filterTypes: string[];
  toggleFilter: (id: string) => void;

  displayDays: Date[];
  orgSettings: { excludeWeekends?: boolean; excludeHolidays?: boolean; [key: string]: unknown };
  loading: boolean;
  holidays: Record<string, string>;
  allGroups: string[];
  getPlansForDay: (date: Date) => ActivityPlan[];
  classMatchings: ClassMatching[];
  REQUIRED_SLOTS: string[];
  dailyPlanTemplatesData: DailyPlanTemplate[];
  beneficiaries: Beneficiary[];
  handleGroupClick: (e: React.MouseEvent, date: Date, group: string) => void;
  handleEditPlan: (e: React.MouseEvent, plan: ActivityPlan) => void;
  handleDeletePlan: (e: React.MouseEvent, id: string) => void;
  getStaffName: (uid?: string) => string;
  beneficiaryActivities: BeneficiaryMonthlyActivity[];
}

export default function ActivityPlanCalendar({
  currentMonth, setCurrentMonth, viewType, setViewType, filterTypes, toggleFilter,
  displayDays, orgSettings, loading,
  holidays, allGroups, getPlansForDay, classMatchings, REQUIRED_SLOTS,
  dailyPlanTemplatesData, handleGroupClick, beneficiaryActivities
}: ActivityPlanCalendarProps) {
  
  const WEEKDAYS = orgSettings.excludeWeekends ? ['월', '화', '수', '목', '금'] : ['일', '월', '화', '수', '목', '금', '토'];
  const gridColsClass = orgSettings.excludeWeekends ? 'grid-cols-5' : 'grid-cols-7';
  const colsCount = orgSettings.excludeWeekends ? 5 : 7;

  return (
    <ErrorBoundary fallback={<div className="glass-card p-6 text-center text-red-500 dark:text-red-400">달력 화면을 표시하는 중 문제가 발생했습니다.</div>}>
      {/* 상단 통합 제어 영역 (필터 + 날짜 + 뷰 모드) */}
      <div className="flex flex-col sm:flex-row justify-between items-center gap-4 bg-white dark:bg-surface-900 p-3 rounded-2xl border border-surface-200 dark:border-surface-700 shadow-sm mb-4">
        {/* 왼쪽: 상태 필터 영역 */}
        <div className="flex flex-1 justify-start items-center gap-3 w-full sm:w-auto min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            {[
              { id: 'all', label: '전체' },
              { id: 'complete', label: '계획완료' },
              { id: 'incomplete', label: '계획미완료' },
              { id: 'unentered', label: '계획미입력' },
            ].map(f => (
              <button
                key={f.id}
                onClick={() => toggleFilter(f.id)}
                className={`whitespace-nowrap px-3 py-1.5 rounded-full text-sm font-medium transition-colors border ${
                  filterTypes.includes(f.id)
                    ? 'border-primary-500 bg-primary-50 text-primary-700 dark:bg-primary-900/20 dark:border-primary-500 dark:text-primary-300 shadow-sm' 
                    : 'border-surface-200 dark:border-surface-700 bg-white dark:bg-surface-800 hover:bg-surface-50 dark:hover:bg-surface-700 text-surface-600 dark:text-surface-400'
                }`}
              >
                {f.id !== 'all' && (
                  <span className={`inline-block w-2 h-2 rounded-full mr-2 ${
                    f.id === 'complete' ? 'bg-green-500' : f.id === 'incomplete' ? 'bg-red-500' : 'bg-surface-400'
                  }`}></span>
                )}
                {f.label}
              </button>
            ))}
          </div>
        </div>

        {/* 중앙: 월 선택기 */}
        <div className="flex justify-center shrink-0">
          <input
            type="month"
            value={format(currentMonth, 'yyyy-MM')}
            onChange={(e) => {
              if (e.target.value) {
                setCurrentMonth(parseISO(e.target.value + '-01'));
              }
            }}
            className="input w-auto dark:[color-scheme:dark]"
            aria-label="활동계획 기준 월 선택"
          />
        </div>

        {/* 오른쪽: 뷰어 제어 버튼 */}
        <div className="flex flex-1 justify-end w-full sm:w-auto">
          <div className="flex items-center gap-2 w-full sm:w-auto">
            <div className="flex flex-1 sm:flex-none items-center bg-surface-100 dark:bg-surface-800 p-1 rounded-xl shadow-sm border border-surface-200 dark:border-surface-700">
              {[
                { id: 'month', label: '월' },
                { id: 'week', label: '주' },
              ].map(v => (
                <button
                  key={v.id}
                  onClick={() => setViewType(v.id as 'month' | 'week')}
                  className={`flex-1 sm:flex-none px-4 py-1.5 text-sm font-medium rounded-lg transition-colors ${
                    viewType === v.id 
                      ? 'bg-white dark:bg-surface-700 shadow-sm text-primary-600 dark:text-primary-400' 
                      : 'text-surface-500 dark:text-surface-400 hover:text-surface-700 dark:hover:text-surface-300'
                  }`}
                >
                  {v.label}
                </button>
              ))}
            </div>
            <button
              onClick={() => setCurrentMonth(new Date())}
              className="px-4 py-2 text-sm font-medium rounded-xl transition-colors bg-white dark:bg-surface-800 border border-surface-200 dark:border-surface-700 text-surface-600 dark:text-surface-400 hover:bg-surface-50 dark:hover:bg-surface-700 shadow-sm shrink-0"
            >
              오늘
            </button>
          </div>
        </div>
      </div>

      <div className="card p-0 overflow-hidden shadow-sm border border-surface-200 dark:border-surface-700 rounded-2xl relative min-w-0">
        {/* Calendar Header */}
        <div className={`grid ${gridColsClass} border-b border-surface-200 dark:border-surface-700 bg-surface-100/50 dark:bg-surface-800/50`}>
          {WEEKDAYS.map((day, idx) => (
            <div key={day} className={`p-3 text-center text-sm font-semibold border-surface-200 dark:border-surface-700 ${idx !== colsCount - 1 ? 'border-r' : ''} ${day === '일' ? 'text-red-500' : day === '토' ? 'text-blue-500' : 'text-surface-600 dark:text-surface-400'}`}>
              {day}
            </div>
          ))}
        </div>

        {/* Calendar Grid */}
        <div className={`grid ${gridColsClass} auto-rows-[minmax(120px,auto)] relative bg-surface-200 dark:bg-surface-700 gap-[1px]`}>
          {loading && (
            <div className="absolute inset-0 bg-white/50 dark:bg-surface-900/50 z-10 flex items-center justify-center backdrop-blur-sm">
              <span className="animate-spin text-primary-500 text-3xl">⏳</span>
            </div>
          )}
          {displayDays.map((day) => {
            const isCurrentMonth = isSameMonth(day, currentMonth);
            const isToday = isSameDay(day, new Date());
            const dayPlans = getPlansForDay(day);
            const dateStr = format(day, 'yyyy-MM-dd');
            const isHoliday = !!holidays[dateStr];

            return (
              <div 
                key={day.toString()} 
                className={`
                  min-h-[120px] p-2 transition-all duration-200 relative group
                  ${!isCurrentMonth 
                    ? 'bg-surface-50/50 dark:bg-surface-900/50 opacity-50' 
                    : 'bg-white dark:bg-surface-900'}
                `}
              >
                <div className="flex justify-between items-start mb-1">
                  <span className={`
                    text-sm font-medium w-7 h-7 flex items-center justify-center rounded-full
                    ${isToday 
                      ? (isHoliday || day.getDay() === 0 ? 'bg-red-500 text-white shadow-sm' : 'bg-primary-500 text-white shadow-sm')
                      : isHoliday || day.getDay() === 0 ? 'text-red-500' : 
                      day.getDay() === 6 ? 'text-blue-500' : 
                      'text-surface-700 dark:text-surface-300'
                    }
                    ${!isCurrentMonth && !isToday ? 'opacity-40' : dayPlans.length === 0 && !isToday && !isHoliday && day.getDay() !== 0 ? 'opacity-60' : ''}
                  `} title={isHoliday ? holidays[dateStr] : undefined}>
                    {format(day, 'd')}
                  </span>
                </div>

                <div className="flex flex-col gap-1.5 mt-2">
                  {/* 반별 뱃지 (O/X) */}
                  {!(orgSettings.excludeHolidays && isHoliday) && allGroups.length > 0 && (
                    <div className="flex flex-wrap gap-1">
                      {allGroups.map(grp => {
                        const groupPlans = dayPlans.filter(p => p.group === grp);
                        
                        let isUnentered = groupPlans.length === 0;
                        let isOk = false;
                        let isIncomplete = false;

                        if (!isUnentered) {
                          const members = classMatchings.filter(m => m.group === grp);
                          
                          const hasValidMember = members.some(m => {
                            const act = beneficiaryActivities.find(a => a.beneficiaryId === m.beneficiaryId);
                            return !!act?.dailyPlanTemplateId;
                          });

                          if (members.length > 0 && !hasValidMember) {
                            // 계획틀이 지정된 이용자가 한 명도 없다면 일정(고스트 데이터)이 있어도 미입력으로 간주
                            isUnentered = true;
                          } else if (members.length === 0) {
                            const counts: Record<string, number> = {};
                            REQUIRED_SLOTS.forEach((s: string) => counts[s] = 0);
                            groupPlans.forEach(p => { if (p.timeSlot && counts[p.timeSlot] !== undefined) counts[p.timeSlot]++; });
                            
                            const hasMissing = REQUIRED_SLOTS.length === 0 ? true : REQUIRED_SLOTS.some((s: string) => counts[s] === 0);
                            isOk = REQUIRED_SLOTS.length > 0 && !hasMissing;
                          } else {
                            isOk = true;
                            
                            for (const m of members) {
                              const act = beneficiaryActivities.find(a => a.beneficiaryId === m.beneficiaryId);
                              const tmpl = dailyPlanTemplatesData.find(t => t.id === act?.dailyPlanTemplateId);
                              const requiredSlotsForUser = tmpl ? getSlotsForDate(tmpl, day).map(s => s.name) : REQUIRED_SLOTS;
                              
                              if (requiredSlotsForUser.length === 0) {
                                isOk = false;
                                break;
                              }
                              
                              const userPlans = groupPlans.filter(p => p.beneficiaryId === m.beneficiaryId);
                              
                              const counts: Record<string, number> = {};
                              requiredSlotsForUser.forEach((s: string) => counts[s] = 0);
                              userPlans.forEach(p => { if (p.timeSlot && counts[p.timeSlot] !== undefined) counts[p.timeSlot]++; });
                              
                              const uMissing = requiredSlotsForUser.some((s: string) => counts[s] === 0);
                              
                              if (uMissing) {
                                isOk = false;
                                break;
                              }
                            }
                          }
                          isIncomplete = !isOk;
                        }

                        if (!filterTypes.includes('all')) {
                          if (isOk && !filterTypes.includes('complete')) return null;
                          if (isIncomplete && !filterTypes.includes('incomplete')) return null;
                          if (isUnentered && !filterTypes.includes('unentered')) return null;
                        }

                        if (isUnentered) {
                          return (
                            <div key={grp} role="button" tabIndex={0} aria-label={`${grp} 반 계획 입력`} onClick={(e) => handleGroupClick(e, day, grp)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); handleGroupClick(e as unknown as React.MouseEvent, day, grp); } }} className="text-[10px] px-1.5 py-0.5 rounded bg-surface-100 dark:bg-surface-800 text-surface-400 dark:text-surface-500 cursor-pointer hover:bg-surface-200 dark:hover:bg-surface-700 flex items-center gap-1 transition-colors border border-transparent">
                              <span>{grp}</span>
                              <span className="font-normal">-</span>
                            </div>
                          );
                        }
                        
                        return (
                          <div key={grp} role="button" tabIndex={0} aria-label={`${grp} 반 계획 ${isOk ? '확인' : '입력'}`} onClick={(e) => handleGroupClick(e, day, grp)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); handleGroupClick(e as unknown as React.MouseEvent, day, grp); } }} className={`text-[10px] px-1.5 py-0.5 rounded cursor-pointer font-bold flex items-center gap-1 transition-colors border ${isOk ? 'bg-green-50 dark:bg-green-900/20 text-green-700 dark:text-green-400 border-green-200 dark:border-green-800/50 hover:bg-green-100 dark:hover:bg-green-900/40' : 'bg-red-50 dark:bg-red-900/20 text-red-700 dark:text-red-400 border-red-200 dark:border-red-800/50 hover:bg-red-100 dark:hover:bg-red-900/40'}`}>
                            <span>{grp}</span>
                            <span>{isOk ? 'O' : 'X'}</span>
                          </div>
                        );
                      })}
                    </div>
                  )}
                  
                  {/* 1:1 일정 (사용 안함) */}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </ErrorBoundary>
  );
}
