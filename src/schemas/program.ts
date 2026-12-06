import { z } from 'zod';
import { PROGRAM_MAIN_CATEGORIES, ProgramMainCategory } from '../lib/constants';
import { dateStringOrTimestamp } from './common';

export { PROGRAM_MAIN_CATEGORIES };
export type { ProgramMainCategory };

export const ProgramSchema = z.object({
  id: z.string().catch(''),
  orgId: z.string().catch(''),
  subCategory: z.string().catch(''),
  midCategory: z.string().catch(''),
  mainCategory: z.string().catch('기타'),
  isActive: z.boolean().catch(true),
  createdAt: dateStringOrTimestamp.catch('')
});

/** 프로그램 분류표 타입 */
export type Program = z.infer<typeof ProgramSchema>;

export const ProgramFormDataSchema = ProgramSchema.omit({
  id: true,
  orgId: true,
  createdAt: true
});

export type ProgramFormData = z.infer<typeof ProgramFormDataSchema>;
