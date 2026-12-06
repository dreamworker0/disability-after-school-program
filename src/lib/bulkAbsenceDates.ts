import { eachDayOfInterval, format, isWeekend, parseISO } from 'date-fns';
import type { ActivityRecord } from '../types/activityRecord';
import type { ScheduleSetting } from '../types/scheduleSetting';
import { resolveExclusionSettings } from './utils/workingDayUtils';

/**
 * 기간 내 결석 등록 대상일(공휴일·주말 제외 후)을 산출한다.
 *
 * 주말 제외 여부는 설정 이력(scheduleSettings)을 따르되, 이력은 월 단위라 기간이
 * 여러 달에 걸치면 달마다 달라질 수 있다. 그래서 기간 전체가 아니라 **날짜별로**
 * 그 달의 설정을 확인한다. 이력이 없는 달은 기존 동작대로 주말을 제외한다.
 *
 * 공휴일(holidays)은 설정과 무관하게 항상 제외한다 — 결석 등록은 기관이 문을 연
 * 날에만 의미가 있고, holidays 맵은 법정 공휴일과 기관 커스텀 휴일이 이미 병합된
 * 상태라 둘을 구분할 수 없다.
 */
export function listBulkAbsenceTargetDays(
  startDate: string,
  endDate: string,
  holidays: Record<string, string>,
  scheduleSettings: ScheduleSetting[],
): Date[] {
  const allDays = eachDayOfInterval({
    start: parseISO(startDate),
    end: parseISO(endDate),
  });

  return allDays.filter(d => {
    const dateStr = format(d, 'yyyy-MM-dd');
    if (holidays[dateStr]) return false;
    if (!isWeekend(d)) return true;
    return !resolveExclusionSettings(scheduleSettings, dateStr.slice(0, 7)).excludeWeekends;
  });
}

/** 연속 결석 등록 대상 날짜 계산 결과 */
export interface BulkAbsenceTargetInfo {
  /** 주말(설정에 따름)/공휴일을 제외한 전체 대상 날짜 문자열(yyyy-MM-dd) */
  allWeekdays: string[];
  /** 주말(설정에 따름)/공휴일을 제외한 대상 Date 객체 목록 */
  weekdays: Date[];
  /** 이미 기록(completed/pending_review/absent)이 있어 건너뛰는 날짜 */
  datesWithExisting: string[];
  /** 기존 기록이 없어 실제로 결석 등록될 날짜 */
  newDates: string[];
  /** 기간 내 전체 일수(제외된 날 포함) */
  totalDays: number;
  /** 대상에서 제외된 주말/공휴일 일수 */
  weekendCount: number;
}

/**
 * 연속 결석 등록 화면에서 시작/종료일·공휴일·기존 기록을 입력받아
 * "실제 결석 처리할 날짜"를 계산한다(React/Firestore 의존 없는 순수 함수).
 *
 * - 시작일/종료일이 비었거나 시작 > 종료면 null 을 반환한다.
 * - 공휴일은 항상, 주말은 그 달의 설정 이력에 따라 제외한다
 *   (listBulkAbsenceTargetDays 참고). scheduleSettings 를 넘기지 않으면 주말을 제외한다.
 * - 해당 당사자에게 completed/pending_review/absent 상태 기록이 이미 있는 날은
 *   datesWithExisting 으로 분류하고 나머지를 newDates 로 분류한다.
 */
export function computeBulkAbsenceTargetInfo(
  startDate: string,
  endDate: string,
  holidays: Record<string, string>,
  records: ActivityRecord[],
  beneficiaryId: string,
  scheduleSettings: ScheduleSetting[] = [],
): BulkAbsenceTargetInfo | null {
  if (!startDate || !endDate || startDate > endDate) return null;

  const totalDays = eachDayOfInterval({
    start: parseISO(startDate),
    end: parseISO(endDate),
  }).length;

  const weekdays = listBulkAbsenceTargetDays(startDate, endDate, holidays, scheduleSettings);
  const weekdayStrings = weekdays.map(d => format(d, 'yyyy-MM-dd'));

  // 기존 기록 확인
  const datesWithExisting = weekdayStrings.filter(dateStr =>
    records.some(r =>
      r.beneficiaryId === beneficiaryId &&
      r.date === dateStr &&
      (r.status === 'completed' || r.status === 'pending_review' || r.status === 'absent')
    )
  );

  const newDates = weekdayStrings.filter(d => !datesWithExisting.includes(d));

  return {
    allWeekdays: weekdayStrings,
    weekdays,
    datesWithExisting,
    newDates,
    totalDays,
    weekendCount: totalDays - weekdays.length,
  };
}
