/** 하루 계획틀 타입 */
import { z } from 'zod';

/** 계획틀의 개별 시간 슬롯 — fromDoc 안전 파싱용 .catch 폴백 포함 */
export const DailyPlanTemplateSlotSchema = z.object({
  id: z.string().catch(''),
  name: z.string().catch(''),       // 슬롯 이름 (예: 오전송영, 오전, 점심)
  startTime: z.string().catch(''),  // 'HH:mm'
  endTime: z.string().catch(''),    // 'HH:mm'
});

export type DailyPlanTemplateSlot = z.infer<typeof DailyPlanTemplateSlotSchema>;

/** 요일 (JS Date.getDay() 기준: 0=일 ~ 6=토) */
export type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6;

export const WEEKDAY_LABELS: Record<Weekday, string> = {
  0: '일', 1: '월', 2: '화', 3: '수', 4: '목', 5: '금', 6: '토',
};

/** 화면 표시 순서: 월~일 */
export const WEEKDAY_ORDER: Weekday[] = [1, 2, 3, 4, 5, 6, 0];

/** 요일별 슬롯 override 맵. 키가 없거나 빈 배열이면 기본(slots)을 사용한다. */
export type SlotsByWeekday = Partial<Record<Weekday, DailyPlanTemplateSlot[]>>;

/** 하루 계획틀 단일 문서 */
export interface DailyPlanTemplate {
  id: string;
  orgId: string;
  label: string;                    // 계획틀 이름 (예: 기본형, 오전반, 단시간형)
  slots: DailyPlanTemplateSlot[];   // 기본(공통) 시간 슬롯 — 요일별 override가 없을 때 사용
  slotsByWeekday?: SlotsByWeekday;  // 요일별 override (있는 요일만 키 존재)
  createdAt: string;
  updatedAt: string;
}

export type DailyPlanTemplateFormData = Omit<DailyPlanTemplate, 'id' | 'orgId' | 'createdAt' | 'updatedAt'>;

/** 해당 요일의 적용 슬롯 반환. override가 없거나 비어있으면 기본 slots 사용. */
export function getSlotsForWeekday(
  template: Pick<DailyPlanTemplate, 'slots' | 'slotsByWeekday'>,
  weekday: Weekday,
): DailyPlanTemplateSlot[] {
  const override = template.slotsByWeekday?.[weekday];
  return override && override.length > 0 ? override : template.slots;
}

/** 날짜의 요일을 계산해 적용 슬롯 반환. 문자열은 'YYYY-MM-DD' 형식을 기대한다. */
export function getSlotsForDate(
  template: Pick<DailyPlanTemplate, 'slots' | 'slotsByWeekday'>,
  date: Date | string,
): DailyPlanTemplateSlot[] {
  const d = typeof date === 'string' ? new Date(`${date}T00:00:00`) : date;
  const weekday = d.getDay() as Weekday;
  return getSlotsForWeekday(template, weekday);
}

/** 요일별 override 존재 여부 (어떤 요일이라도 별도 설정이 있으면 true) */
export function hasWeekdayOverrides(template: Pick<DailyPlanTemplate, 'slotsByWeekday'>): boolean {
  const map = template.slotsByWeekday;
  if (!map) return false;
  return Object.values(map).some(arr => Array.isArray(arr) && arr.length > 0);
}
