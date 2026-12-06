export interface DiscrepancyStats {
  match: number;
  mismatch: number;
  missingRecord: number;
  missingVoucher: number;
  missingPlan: number;
  firstMismatchDate?: string;
  firstMissingRecordDate?: string;
  firstMissingVoucherDate?: string;
  firstMissingPlanDate?: string;
  issueDates: string[];
  mismatchDates: string[];
  missingRecordDates: string[];
  missingVoucherDates: string[];
  missingPlanDates: string[];
}

export type DiscrepanciesByClient = Record<string, DiscrepancyStats>;
