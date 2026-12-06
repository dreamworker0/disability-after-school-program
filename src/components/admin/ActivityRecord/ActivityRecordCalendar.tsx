import { format, parseISO } from 'date-fns';
import { ko } from 'date-fns/locale';
import { X } from 'lucide-react';
import ActivityCalendarCell from '../ActivityCalendarCell';
import type { useActivityRecordManager } from '../../../hooks/useActivityRecordManager';

type ActivityRecordCalendarProps = ReturnType<typeof useActivityRecordManager>;

// 빈 날짜 셀에 매번 새 []를 만들면 memo된 셀의 props 동등성이 깨진다.
const EMPTY_PLANS: ActivityRecordCalendarProps['plansByDate'][string] = [];
const EMPTY_RECORDS: ActivityRecordCalendarProps['recordsByDate'][string] = [];

export default function ActivityRecordCalendar({
  searchParams,
  setSearchParams,
  focusUserId,
  currentMonth,
  setCurrentMonth,
  loading,
  filterTypes,
  toggleFilter,
  pendingReviewCount,
  viewType,
  setViewType,
  calendarContainerRef,
  displayDays,
  WEEKDAYS,
  gridColsClass,
  colsCount,
  plansByDate,
  recordsByDate,
  activeClients,
  dynamicSlots,
  getUserGroup,
  openModal,
  handleStaffRecordClick,
  handleCellClick,
  beneficiaries,
  holidays,
  orgSettings
}: ActivityRecordCalendarProps) {
  return (
    <div className="flex-1 flex flex-col gap-4 min-w-0">
      {/* 상단 통합 제어 영역 (필터 + 날짜 + 뷰 모드) */}
      <div className="flex flex-col sm:flex-row justify-between items-center gap-4 bg-white dark:bg-surface-900 p-3 rounded-2xl border border-surface-200 dark:border-surface-700 shadow-sm">
        {/* 왼쪽: 상태 필터 영역 */}
        <div className="flex flex-1 justify-start items-center gap-3 w-full sm:w-auto min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            {[
              { id: 'all', label: '전체' },
              { id: 'pending_review', label: '미확인', color: 'bg-amber-400' },
              { id: 'completed', label: '기록반영', color: 'bg-emerald-500' },
              { id: 'unrecorded', label: '계획대로', color: 'bg-surface-400' },
            ].map(f => (
              <button
                key={f.id}
                onClick={() => toggleFilter(f.id)}
                className={`whitespace-nowrap px-3 py-1.5 rounded-full text-sm font-medium transition-colors border flex items-center gap-1.5 ${
                  filterTypes.includes(f.id)
                    ? 'border-primary-500 bg-primary-50 text-primary-700 dark:bg-primary-900/20 dark:border-primary-500 dark:text-primary-300 shadow-sm' 
                    : 'border-surface-200 dark:border-surface-700 bg-white dark:bg-surface-800 hover:bg-surface-50 dark:hover:bg-surface-700 text-surface-600 dark:text-surface-400'
                }`}
              >
                {f.id !== 'all' && (
                  <span className={`inline-block w-2 h-2 rounded-full shrink-0 ${f.color}`}></span>
                )}
                {f.label}
                {f.id === 'pending_review' && pendingReviewCount > 0 && (
                  <span className="inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 rounded-full text-[10px] font-bold bg-amber-500 text-white">
                    {pendingReviewCount}
                  </span>
                )}
              </button>
            ))}
            {focusUserId && (
              <button
                onClick={() => {
                  searchParams.delete('focusUserId');
                  setSearchParams(searchParams);
                }}
                className="whitespace-nowrap px-3 py-1.5 rounded-full text-sm font-medium transition-colors border border-primary-500 bg-primary-50 text-primary-700 dark:bg-primary-900/30 dark:border-primary-500/50 dark:text-primary-300 shadow-sm flex items-center gap-1 hover:bg-primary-100 dark:hover:bg-primary-900/50"
              >
                <span>{beneficiaries.find(b => b.id === focusUserId)?.name || '선택된 이용자'}만 보기 중</span>
                <X className="w-3.5 h-3.5" />
              </button>
            )}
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
            aria-label="활동기록 기준 월 선택"
          />
        </div>

        {/* 오른쪽: 뷰어 제어 버튼 */}
        <div className="flex flex-1 justify-end w-full sm:w-auto">
          <div className="flex items-center gap-2 w-full sm:w-auto">
            <div className="flex flex-1 sm:flex-none items-center bg-surface-100 dark:bg-surface-800 p-1 rounded-xl shadow-sm border border-surface-200 dark:border-surface-700">
              {[
                { id: 'month', label: '월' },
                { id: 'week', label: '주' },
                { id: 'day', label: '일' }
              ].map(v => (
                <button
                  key={v.id}
                  onClick={() => setViewType(v.id as 'month' | 'week' | 'day')}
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
              onClick={() => {
                setCurrentMonth(new Date());
                if (viewType === 'day') setViewType('month');
              }}
              className="px-4 py-2 text-sm font-medium rounded-xl transition-colors bg-white dark:bg-surface-800 border border-surface-200 dark:border-surface-700 text-surface-600 dark:text-surface-400 hover:bg-surface-50 dark:hover:bg-surface-700 shadow-sm shrink-0"
            >
              오늘
            </button>
          </div>
        </div>
      </div>

      <div ref={calendarContainerRef} className="card p-0 overflow-hidden shadow-sm border border-surface-200 dark:border-surface-700 rounded-2xl min-w-0">
        {/* Calendar Header */}
        {viewType !== 'day' ? (
          <div className={`grid ${gridColsClass} border-b border-surface-200 dark:border-surface-700 bg-surface-100/50 dark:bg-surface-800/50`}>
            {WEEKDAYS.map((day, idx) => (
              <div key={day} className={`p-3 text-center text-sm font-semibold border-surface-200 dark:border-surface-700 ${idx !== colsCount - 1 ? 'border-r' : ''} ${day === '일' ? 'text-red-500' : day === '토' ? 'text-blue-500' : 'text-surface-600 dark:text-surface-400'}`}>
                {day}
              </div>
            ))}
          </div>
        ) : (
          <div className="border-b border-surface-200 dark:border-surface-700 bg-surface-100/50 dark:bg-surface-800/50 p-3 text-center text-sm font-semibold text-surface-600 dark:text-surface-400">
            {format(currentMonth, 'M월 d일 (E)', { locale: ko })}
          </div>
        )}

        {/* Calendar Grid */}
        <div className={`grid ${viewType === 'day' ? 'grid-cols-1' : gridColsClass} auto-rows-[minmax(100px,auto)] relative bg-surface-200 dark:bg-surface-700 gap-[1px]`}>
          {loading && (
            <div className="absolute inset-0 bg-white/50 dark:bg-surface-900/50 z-10 flex items-center justify-center backdrop-blur-sm">
              <span className="animate-spin text-primary-500 text-3xl">⏳</span>
            </div>
          )}
          {displayDays.map((day) => {
            const isCurrentMonth = currentMonth.getMonth() === day.getMonth();
            const isToday = new Date().toDateString() === day.toDateString();
            const dateStr = format(day, 'yyyy-MM-dd');
            const dayPlans = plansByDate[dateStr] || EMPTY_PLANS;
            const dayRecords = recordsByDate[dateStr] || EMPTY_RECORDS;
            const isHoliday = !!holidays[dateStr];

            return (
              <ActivityCalendarCell
                key={day.toString()}
                day={day}
                isCurrentMonth={isCurrentMonth}
                isToday={isToday}
                dateStr={dateStr}
                dayPlans={dayPlans}
                dayRecords={dayRecords}
                isHoliday={isHoliday}
                holidayName={holidays[dateStr]}
                activeClients={activeClients}
                filterTypes={filterTypes}
                orgSettings={orgSettings}
                dynamicSlots={dynamicSlots}
                getUserGroup={getUserGroup}
                openModal={openModal}
                handleCellClick={handleCellClick}
                onStaffRecordClick={handleStaffRecordClick}
              />
            );
          })}
        </div>
      </div>
    </div>
  );
}
