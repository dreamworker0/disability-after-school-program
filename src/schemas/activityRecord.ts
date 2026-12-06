import { z } from 'zod';
import { dateStringOrTimestamp } from './common';

export const ActivityRecordSchema = z.object({
  id: z.string().catch(''),
  orgId: z.string().catch(''),
  beneficiaryId: z.string().catch(''),
  beneficiaryName: z.string().catch(''),
  date: z.string().catch(''),
  timeSlot: z.string().nullish().catch(null),
  startTime: z.string().nullish().catch(null), // 'HH:mm'
  endTime: z.string().nullish().catch(null),   // 'HH:mm'
  programCategory: z.string().catch(''),
  activityNote: z.string().nullish().catch(null),
  supportContent: z.string().catch(''),
  bodyTemp: z.string().nullish().catch(null),
  specialNote: z.string().nullish().catch(null),
  substituteStaffId: z.string().nullish().catch(null),
  substituteStaffName: z.string().nullish().catch(null),
  substituteStaffNameOverride: z.string().nullish().catch(null),
  arrivalTime: z.string().nullish().catch(null),
  departureTime: z.string().nullish().catch(null),
  activityContent: z.string().nullish().catch(null),
  observationNote: z.string().nullish().catch(null),
  paymentApproved: z.boolean().catch(false),
  paymentModified: z.boolean().catch(false),
  createdBy: z.string().catch(''),
  createdAt: dateStringOrTimestamp.catch(''),
  updatedAt: dateStringOrTimestamp.catch(''),
  status: z.enum(['completed', 'hidden', 'pending_review', 'absent']).nullish().catch(null),
  /** 연속 결석 일괄 등록으로 만든 문서의 표식(등록 1회당 하나). 되돌리기는 이 표식이 있는 문서만 지운다. */
  bulkAbsenceBatchId: z.string().nullish().catch(null),
});

/** 실제 활동기록 타입 */
export type ActivityRecord = z.infer<typeof ActivityRecordSchema>;

export const ActivityRecordFormDataSchema = ActivityRecordSchema.omit({
  id: true,
  orgId: true,
  createdBy: true,
  createdAt: true,
  updatedAt: true,
});

export type ActivityRecordFormData = z.infer<typeof ActivityRecordFormDataSchema>;
