import type { CitySplitSlot } from '../../../hooks/monthlyActivityReport/utils';

/** 국비(비시비) 월별 표의 1일 행 — 기록지·계획지 공용 (계획지는 recordText/noteText 미사용) */
export interface MonthlyReportRow {
  hasIssue?: boolean;
  date?: Date;
  dayStr?: string;
  dayOfWeek?: string;
  provider?: string;
  planText?: string;
  recordText?: string;
  noteText?: string;
  dailyInternal: number;
  dailyExternal: number;
  dailyCoop: number;
  dailyTrans: number;
}

/** 상단 요약 표·합계 행이 사용하는 월 합계 값 (reportData의 부분 집합) */
export interface MonthlySummaryTotals {
  totalPlannedTime: number;
  totalInternalTime: number;
  totalExternalTime: number;
  totalCoopTime: number;
  totalTransTime: number;
  totalActivityTime: number;
  programTime: number;
  reducedHoursReason?: string;
}

export interface CityCategoryTotals { 합계: number; 국비: number; 시비: number }

export interface CityTotals {
  내부: CityCategoryTotals;
  외부: CityCategoryTotals;
  협력: CityCategoryTotals;
  송영: CityCategoryTotals;
}

/** 시비 표의 1일 행 공통 필드 — 기록지는 noteText를 추가로 확장한다 */
export interface CityReportRowBase {
  hasIssue?: boolean;
  dayStr: string;
  dayOfWeek: string;
  provider: string;
  planSlots: CitySplitSlot[];
  recordSlots: CitySplitSlot[];
}

export interface CityReportData<TRow extends CityReportRowBase = CityReportRowBase> {
  rows: TRow[];
  totals: CityTotals;
  programTime: number;
  transTime: number;
  totalActivityTime: number;
  totalPlannedTime: number;
  allottedHours: number;
  cityHours: number;
  reducedHoursReason: string;
}

/** 시간 표기: 소수 첫째 자리 반올림 후 항상 한 자리로 (예: 3 → '3.0') */
export const fmtHours = (n: number) => (Math.round(n * 10) / 10).toFixed(1);

/** 재원(합계/국비/시비)별 4개 카테고리 합산 함수 생성 */
export const sumFundOf = (totals: CityTotals) => (k: keyof CityCategoryTotals) =>
  totals.내부[k] + totals.외부[k] + totals.협력[k] + totals.송영[k];

/** 총 활동시간 대비 백분율(%) 계산 함수 생성 — 총 시간이 0이면 0% */
export const pctOf = (totalActivityTime: number) => (n: number) =>
  totalActivityTime > 0 ? Math.round((n / totalActivityTime) * 100) : 0;
