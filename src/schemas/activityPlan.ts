import { z } from 'zod';
import { TIME_SLOTS, TimeSlot } from '../lib/constants';
import { dateStringOrTimestamp } from './common';

export const ActivityPlanSchema = z.object({
  id: z.string().catch(''),
  orgId: z.string().catch(''),
  date: z.string().catch(''),
  
  // -- (집단) 방과후활동/방과후활동 등의 경우 --
  group: z.string().nullish().catch(null),
  dailyPlanTemplateLabel: z.string().nullish().catch(null),  // 엑셀 업로드 시 하루 계획틀 이름 (Firestore 미저장)
  program: z.string().nullish().catch(null),
  programId: z.string().nullish().catch(null),
  // 프로그램 대분류/중분류 denormalize (분류표에서 프로그램이 삭제되어도
  // 계획 재저장 시 원래 분류로 복원할 수 있게 함) — 하위호환 위해 nullish
  programMainCategory: z.string().nullish().catch(null),
  programMidCategory: z.string().nullish().catch(null),
  timeSlot: z.string().nullish().catch(null),

  // -- (1:1) 활동지원서비스의 경우 --
  staffUid: z.string().nullish().catch(null),
  beneficiaryId: z.string().nullish().catch(null),
  startTime: z.string().nullish().catch(null), // 'HH:mm'
  endTime: z.string().nullish().catch(null),   // 'HH:mm'
  activityType: z.string().nullish().catch(null),

  // -- 활동기록(실적 입력) 필드 --
  clientId: z.string().nullish().catch(null),
  clientName: z.string().nullish().catch(null),
  status: z.enum(['planned', 'completed', 'absent', 'hidden']).nullish().catch('planned'),
  programCategory: z.string().nullish().catch(null),
  substituteStaffUid: z.string().nullish().catch(null),
  substituteStaffName: z.string().nullish().catch(null),
  recordDetail: z.string().nullish().catch(null),
  note: z.string().nullish().catch(null),
  planTitle: z.string().nullish().catch(null), // 구버전 호환용

  createdBy: z.string().catch(''),
  createdAt: dateStringOrTimestamp.catch(''),
  updatedAt: dateStringOrTimestamp.catch(''),
});

/** 활동계획 타입 (집단 프로그램 및 1:1 활동지원 겸용) */
export type ActivityPlan = z.infer<typeof ActivityPlanSchema>;

export const ActivityPlanFormDataSchema = ActivityPlanSchema.omit({
  id: true,
  orgId: true,
  createdBy: true,
  createdAt: true,
  updatedAt: true,
});

export type ActivityPlanFormData = z.infer<typeof ActivityPlanFormDataSchema>;

export { TIME_SLOTS };
export type { TimeSlot };
