import { z } from 'zod';
import { dateStringOrTimestamp } from '../schemas/common';

/**
 * 당사자 월별 활동 정보 (월별 × 당사자 조합으로 독립 저장)
 * 읽기(fromDoc) 안전 파싱용 — 모든 필드에 .catch 폴백을 두어 렌더 크래시를 방지한다.
 */
export const BeneficiaryMonthlyActivitySchema = z.object({
  /** Firestore 문서 ID */
  id: z.string().catch(''),
  /** 기관 ID */
  orgId: z.string().catch(''),
  /** 당사자 ID */
  beneficiaryId: z.string().catch(''),
  /** "YYYY-MM" 형식 */
  yearMonth: z.string().catch(''),
  /** 하루 계획틀 템플릿 ID (선택) */
  dailyPlanTemplateId: z.string().optional().catch(undefined),
  /** 특이사항 (선택) */
  note: z.string().optional().catch(undefined),
  /** 계획시간 축소 사유 (선택) */
  reducedHoursReason: z.string().optional().catch(undefined),
  /** 시비(시 추가급여) 적용 여부 (기본값: false) */
  cityHoursEnabled: z.boolean().catch(false),
  /** 마지막 수정 일시 */
  updatedAt: dateStringOrTimestamp.catch(''),
});

export type BeneficiaryMonthlyActivity = z.infer<typeof BeneficiaryMonthlyActivitySchema>;

/** 저장 시 사용하는 폼 데이터 타입 (id, orgId, beneficiaryId, yearMonth 제외) */
export interface BeneficiaryMonthlyActivityFormData {
  dailyPlanTemplateId?: string;
  note?: string;
  reducedHoursReason?: string;
  /** 시비(시 추가급여) 적용 여부 */
  cityHoursEnabled?: boolean;
}
