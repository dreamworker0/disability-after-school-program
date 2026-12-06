import type { Weekday } from '../../../types/dailyPlanTemplate';

export interface DailyPlanTemplateItem {
  id: string;
  name: string;
  startTime: string;
  endTime: string;
  placeholderText?: string;
}

export type SlotsByWeekdayItems = Partial<Record<Weekday, DailyPlanTemplateItem[]>>;

export interface DailyPlanTemplateSaveData {
  slots: DailyPlanTemplateItem[];
  slotsByWeekday?: SlotsByWeekdayItems;
}
