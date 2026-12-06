import { z } from 'zod';

export const SubstituteStaffSchema = z.object({
  id: z.string(),
  orgId: z.string(),
  yearMonth: z.string().regex(/^\d{4}-\d{2}$/, "YYYY-MM 형식이어야 합니다."),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "YYYY-MM-DD 형식이어야 합니다."),
  originalStaffId: z.string(),
  originalStaffName: z.string(),
  substituteStaffId: z.string(),
  substituteStaffName: z.string(),
  reason: z.string().optional(),
  createdBy: z.string(),
  createdAt: z.string(),
  updatedAt: z.string()
});

/** 대체인력 타입 */
export type SubstituteStaff = z.infer<typeof SubstituteStaffSchema>;

export type SubstituteStaffFormData = Omit<SubstituteStaff, 'id' | 'orgId' | 'createdBy' | 'createdAt' | 'updatedAt'>;
