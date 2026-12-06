/**
 * useActivityCalendarView — 활동기록 화면의 달력 뷰 상태/파생값.
 *
 * 현재 월(currentMonth)과 뷰 타입(month/week/day), 표시할 날짜 목록과 그리드 메타,
 * 월/주/일 이동 핸들러를 담당한다. URL의 month 파라미터(focusMonth)와 동기화한다.
 *
 * useActivityRecordManager 에서 분리한 응집 단위 — 동작은 동일하다.
 */
import { useState, useEffect, useMemo } from 'react';
import {
  format, addMonths, subMonths, startOfMonth, endOfMonth, startOfWeek, endOfWeek,
  eachDayOfInterval, isSameMonth, parseISO, addWeeks, subWeeks, addDays, subDays,
} from 'date-fns';

export type ActivityCalendarViewType = 'month' | 'week' | 'day';

/**
 * @param excludeWeekendsFor 표시 중인 달에 적용할 주말 제외 여부를 돌려주는 함수.
 *   주말 제외는 월별 설정 이력(scheduleSettings)에 따라 달라지므로, 고정 boolean 이 아니라
 *   달을 받는 함수로 받는다 — 그래야 currentMonth 를 소유한 이 훅과 순환 의존이 생기지 않는다.
 */
export function useActivityCalendarView(
  focusMonth: string | null,
  excludeWeekendsFor: (month: Date) => boolean,
) {
  const [currentMonth, setCurrentMonth] = useState(() => {
    if (focusMonth) {
      const parsedDate = parseISO(focusMonth + '-01');
      if (!isNaN(parsedDate.getTime())) {
        return parsedDate;
      }
    }
    return new Date();
  });
  const [viewType, setViewType] = useState<ActivityCalendarViewType>('month');

  // URL month 파라미터가 바뀌면 현재 월을 동기화한다.
  useEffect(() => {
    if (focusMonth) {
      const parsedDate = parseISO(focusMonth + '-01');
      if (!isNaN(parsedDate.getTime()) && !isSameMonth(parsedDate, currentMonth)) {
        setCurrentMonth(parsedDate);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusMonth]);

  // 표시 중인 달 기준으로 확정된 주말 제외 여부 — 헤더 요일과 그리드 열 수가 여기에 맞춰진다.
  const excludeWeekends = excludeWeekendsFor(currentMonth);

  const displayDays = useMemo(() => {
    let startDay, endDay;
    if (viewType === 'month') {
      startDay = startOfWeek(startOfMonth(currentMonth), { weekStartsOn: 0 });
      endDay = endOfWeek(endOfMonth(currentMonth), { weekStartsOn: 0 });
    } else if (viewType === 'week') {
      startDay = startOfWeek(currentMonth, { weekStartsOn: 0 });
      endDay = endOfWeek(currentMonth, { weekStartsOn: 0 });
    } else {
      startDay = currentMonth;
      endDay = currentMonth;
    }

    const days = eachDayOfInterval({ start: startDay, end: endDay });
    return days.filter(day => {
      if (excludeWeekends) {
        const dayOfWeek = day.getDay();
        return dayOfWeek !== 0 && dayOfWeek !== 6;
      }
      return true;
    });
  }, [currentMonth, viewType, excludeWeekends]);

  const WEEKDAYS = excludeWeekends ? ['월', '화', '수', '목', '금'] : ['일', '월', '화', '수', '목', '금', '토'];
  const gridColsClass = excludeWeekends ? 'grid-cols-5' : 'grid-cols-7';
  const colsCount = excludeWeekends ? 5 : 7;

  // 공통 프로그램(일정 삽입) 모달의 날짜 입력 범위 (로드된 월 = records 커버 범위)
  const commonProgramDateBounds = useMemo(() => ({
    min: format(startOfMonth(currentMonth), 'yyyy-MM-dd'),
    max: format(endOfMonth(currentMonth), 'yyyy-MM-dd'),
  }), [currentMonth]);

  const handlePrevMonth = () => {
    if (viewType === 'month') setCurrentMonth(subMonths(currentMonth, 1));
    else if (viewType === 'week') setCurrentMonth(subWeeks(currentMonth, 1));
    else setCurrentMonth(subDays(currentMonth, 1));
  };
  const handleNextMonth = () => {
    if (viewType === 'month') setCurrentMonth(addMonths(currentMonth, 1));
    else if (viewType === 'week') setCurrentMonth(addWeeks(currentMonth, 1));
    else setCurrentMonth(addDays(currentMonth, 1));
  };

  return {
    currentMonth,
    setCurrentMonth,
    viewType,
    setViewType,
    displayDays,
    WEEKDAYS,
    gridColsClass,
    colsCount,
    commonProgramDateBounds,
    handlePrevMonth,
    handleNextMonth,
  };
}
