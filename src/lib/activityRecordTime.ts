/**
 * 활동기록의 "실효 활동 시간" 해석 공통 헬퍼.
 *
 * 현재 시스템은 "하루 = 계획틀의 명명 슬롯, 슬롯당 기록 1건"을 전제로 하지만,
 * 시간 기반 전환(다중/임의 시간 기록) 과정에서 한 기록의 시작/종료 시간을
 * 일관된 우선순위로 해석할 단일 진입점이 필요하다.
 *
 * 우선순위: 기록 자체의 startTime/endTime → 계획틀 슬롯(이름 매칭) 시간 → 기본 템플릿 폴백.
 * (기존 monthlyReportCalculations / useActivityRecordModal 의 폴백 규칙과 동일)
 */
import { calculateDurationHours, DEFAULT_TEMPLATE } from '../hooks/monthlyActivityReport/utils';
import type { ActivityRecord } from '../types/activityRecord';

export type SlotTimes = { name: string; startTime: string; endTime: string };

/** 'HH:mm' 형태의 유효 시간인지 */
export const isValidTime = (t?: string | null): t is string =>
  !!t && t.includes(':') && t.trim().length > 2;

type RecordTimeFields = Pick<ActivityRecord, 'timeSlot' | 'startTime' | 'endTime'>;

/**
 * 기록의 실효 시작/종료 시간을 해석한다.
 * @param record  timeSlot/startTime/endTime 을 가진 기록
 * @param slots   해당 이용자·날짜에 적용되는 계획틀 슬롯 목록(이름→시간 폴백용)
 */
export function getRecordTimeRange(record: RecordTimeFields, slots: SlotTimes[] = []): { start: string; end: string } {
  const slot = slots.find(s => s.name === record.timeSlot);
  const fallback = DEFAULT_TEMPLATE.find(s => s.name === record.timeSlot);
  const start = isValidTime(record.startTime)
    ? record.startTime
    : (slot?.startTime || fallback?.startTime || '');
  const end = isValidTime(record.endTime)
    ? record.endTime
    : (slot?.endTime || fallback?.endTime || '');
  return { start, end };
}

/** 기록의 실효 활동 시간(시간 단위). 시작/종료가 없거나 역순이면 0. */
export function getRecordDurationHours(record: RecordTimeFields, slots: SlotTimes[] = []): number {
  const { start, end } = getRecordTimeRange(record, slots);
  return calculateDurationHours(start, end);
}
