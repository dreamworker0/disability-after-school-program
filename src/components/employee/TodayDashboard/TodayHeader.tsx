import React, { useRef, useEffect, memo } from 'react';
import { format, isSameDay, isBefore, startOfDay, getDay, addMonths, subMonths, startOfMonth, endOfMonth, eachDayOfInterval } from 'date-fns';
import { ko } from 'date-fns/locale';
import { ChevronLeft, ChevronRight, Calendar, Lock } from 'lucide-react';

interface TodayHeaderProps {
  selectedDate: Date;
  onPrevDay: () => void;
  onNextDay: () => void;
  onDateSelect: (date: Date) => void;
  isReadOnly: boolean;
  sevenDaysAgo: Date;
  today: Date;
  showCalendar: boolean;
  setShowCalendar: React.Dispatch<React.SetStateAction<boolean>>;
  calendarMonth: Date;
  setCalendarMonth: React.Dispatch<React.SetStateAction<Date>>;
}

export default memo(function TodayHeader({
  selectedDate,
  onPrevDay,
  onNextDay,
  onDateSelect,
  isReadOnly,
  sevenDaysAgo,
  today,
  showCalendar,
  setShowCalendar,
  calendarMonth,
  setCalendarMonth,
}: TodayHeaderProps) {
  const calendarRef = useRef<HTMLDivElement>(null);
  const isTodayDate = isSameDay(selectedDate, today);

  // 달력 외부 클릭 시 닫기
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (calendarRef.current && !calendarRef.current.contains(e.target as Node)) {
        setShowCalendar(false);
      }
    };
    if (showCalendar) document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [showCalendar, setShowCalendar]);

  // 달력 그리드 생성
  const calendarStart = startOfMonth(calendarMonth);
  const calendarDays = eachDayOfInterval({ start: calendarStart, end: endOfMonth(calendarMonth) });
  const startDow = getDay(calendarStart);

  return (
    <div className="flex flex-col gap-3">
      <h1 className="text-2xl font-bold text-surface-900 dark:text-surface-50 flex items-center gap-2">
        📝 하루 활동
      </h1>
      
      <div className="flex items-center gap-2 mt-1">
        <button
          onClick={onPrevDay}
          aria-label="이전 날짜 보기"
          className="p-1.5 rounded-full hover:bg-surface-200 dark:hover:bg-surface-700 text-surface-600 dark:text-surface-400 transition-colors bg-white dark:bg-surface-800 border border-surface-200 dark:border-surface-700 shadow-sm"
        >
          <ChevronLeft className="w-5 h-5" />
        </button>

        {/* 달력 팝업 트리거 */}
        <div className="relative" ref={calendarRef}>
          <button
            onClick={() => { setShowCalendar(v => !v); setCalendarMonth(selectedDate); }}
            aria-haspopup="dialog"
            aria-expanded={showCalendar}
            className="flex items-center gap-1.5 text-sm font-medium text-surface-700 bg-surface-100 dark:bg-surface-800 dark:text-surface-300 px-4 py-1.5 rounded-full border border-surface-200 dark:border-surface-700 hover:border-primary-400 dark:hover:border-primary-500 hover:text-primary-600 dark:hover:text-primary-400 transition-all cursor-pointer"
          >
            <Calendar className="w-4 h-4 text-primary-500" />
            {format(selectedDate, 'yyyy년 M월 d일 (EEEE)', { locale: ko })}
            {isTodayDate && <span className="ml-1 text-[10px] text-primary-600 font-bold bg-primary-100 dark:bg-primary-900/50 px-1.5 py-0.5 rounded-md">하루</span>}
            {isReadOnly && <Lock className="w-3 h-3 text-amber-400 ml-0.5" />}
          </button>

          {/* 달력 팝업 */}
          {showCalendar && (
            <div
              role="dialog"
              aria-label="날짜 선택"
              className="absolute top-full mt-2 left-1/2 -translate-x-1/2 z-50 bg-white dark:bg-surface-900 border border-surface-200 dark:border-surface-700 rounded-2xl shadow-2xl p-4 w-72 animate-fade-in"
            >
              {/* 월 네비게이션 */}
              <div className="flex items-center justify-between mb-3">
                <button
                  onClick={() => setCalendarMonth(m => subMonths(m, 1))}
                  aria-label="이전 달 보기"
                  className="p-1.5 rounded-lg hover:bg-surface-100 dark:hover:bg-surface-800 text-surface-500 transition-colors"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  onClick={() => setCalendarMonth(today)}
                  className="text-sm font-bold text-surface-800 dark:text-surface-100 hover:text-primary-600 dark:hover:text-primary-400 transition-colors"
                >
                  {format(calendarMonth, 'yyyy년 M월', { locale: ko })}
                </button>
                <button
                  onClick={() => setCalendarMonth(m => addMonths(m, 1))}
                  aria-label="다음 달 보기"
                  className="p-1.5 rounded-lg hover:bg-surface-100 dark:hover:bg-surface-800 text-surface-500 transition-colors"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>

              {/* 요일 헤더 */}
              <div className="grid grid-cols-7 mb-1">
                {['일','월','화','수','목','금','토'].map((d, i) => (
                  <div key={d} className={`text-center text-[11px] font-semibold py-1 ${i === 0 ? 'text-red-400' : i === 6 ? 'text-blue-400' : 'text-surface-400 dark:text-surface-500'}`}>
                    {d}
                  </div>
                ))}
              </div>

              {/* 날짜 그리드 */}
              <div className="grid grid-cols-7 gap-y-0.5">
                {Array.from({ length: startDow }).map((_, i) => <div key={`e${i}`} />)}
                {calendarDays.map(day => {
                  const isSelected = isSameDay(day, selectedDate);
                  const isToday2 = isSameDay(day, today);
                  const isOld = isBefore(startOfDay(day), sevenDaysAgo);
                  const dow = getDay(day);
                  return (
                    <button
                      key={day.toISOString()}
                      onClick={() => onDateSelect(day)}
                      className={`relative flex items-center justify-center h-8 w-8 mx-auto rounded-full text-xs font-medium transition-all ${
                        isSelected
                          ? 'bg-primary-500 text-white font-bold shadow-md'
                          : isToday2
                          ? 'bg-primary-100 dark:bg-primary-900/40 text-primary-600 dark:text-primary-400 font-bold ring-1 ring-primary-400'
                          : isOld
                          ? 'text-surface-400 dark:text-surface-600 hover:bg-surface-100 dark:hover:bg-surface-800'
                          : dow === 0
                          ? 'text-red-400 hover:bg-red-50 dark:hover:bg-red-900/20'
                          : dow === 6
                          ? 'text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-900/20'
                          : 'text-surface-700 dark:text-surface-200 hover:bg-surface-100 dark:hover:bg-surface-800'
                      }`}
                    >
                      {format(day, 'd')}
                      {isOld && !isSelected && (
                        <span className="absolute bottom-0.5 left-1/2 -translate-x-1/2 w-1 h-1 rounded-full bg-amber-300 dark:bg-amber-600" />
                      )}
                    </button>
                  );
                })}
              </div>

              {/* 범례 */}
              <div className="mt-3 pt-3 border-t border-surface-100 dark:border-surface-800 flex items-center gap-3 text-[10px] text-surface-400 dark:text-surface-500 flex-wrap">
                <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-primary-500 inline-block" />선택됨</span>
                <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-primary-100 ring-1 ring-primary-400 inline-block" />하루</span>
                <span className="flex items-center gap-1"><span className="w-1.5 h-1.5 rounded-full bg-amber-300 inline-block" />읽기전용</span>
              </div>
            </div>
          )}
        </div>

        <button
          onClick={onNextDay}
          aria-label="다음 날짜 보기"
          className="p-1.5 rounded-full hover:bg-surface-200 dark:hover:bg-surface-700 text-surface-600 dark:text-surface-400 transition-colors bg-white dark:bg-surface-800 border border-surface-200 dark:border-surface-700 shadow-sm"
        >
          <ChevronRight className="w-5 h-5" />
        </button>
      </div>

      {/* 읽기 전용 안내 배너 */}
      {isReadOnly && (
        <div className="flex items-center gap-2 px-3 py-2 bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-700/40 rounded-xl text-sm text-amber-700 dark:text-amber-400">
          <Lock className="w-4 h-4 shrink-0" />
          <span>7일 이전 기록은 <strong>확인만</strong> 가능하며 수정할 수 없습니다.</span>
        </div>
      )}
    </div>
  );
});
