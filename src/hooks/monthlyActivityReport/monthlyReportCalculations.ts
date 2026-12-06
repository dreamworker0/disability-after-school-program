/**
 * useMonthlyCalculations 의 거대 계산 로직(불일치 통계·월간 보고서 행 생성)을
 * 순수 함수로 분리한 모듈. 훅은 컨텍스트 객체를 만들어 이 함수들을 호출만 한다.
 * 일별 행 생성은 computeDailyRow, 시비 분할은 computeCityReportData에 위임한다.
 */
import { format, isWeekend } from 'date-fns';
import { calculateDurationHours } from './utils';
import { getRecordDurationHours } from '../../lib/activityRecordTime';
import type { ActivityPlan } from '../../types/activityPlan';
import type { ActivityRecord } from '../../types/activityRecord';
import type { Beneficiary } from '../../types/beneficiary';
import type { User as AppUser } from '../../types/user';
import type { ClassMatching } from '../../types/classMatching';

import type { BeneficiaryMonthlyActivity } from '../../types/beneficiaryMonthlyActivity';
import type { CityHoursSetting } from '../../types/cityHoursSetting';
import type { CityGroupTypeSetting } from '../../types/cityGroupTypeSetting';
import { getGroupTypeRate } from '../../types/cityGroupTypeSetting';
import { getSlotsForDate, type DailyPlanTemplate } from '../../types/dailyPlanTemplate';
import type { VoucherPayment } from '../../types/voucherPayment';
import { getBeneficiaryHoursForMonth } from '../../lib/beneficiaryUtils';
import { resolveVoucherServiceDate } from '../../utils/voucherParserUtils';
import { voucherContribution, sumVoucherContribution } from '../../utils/voucherPaymentRules';
import { computeDailyRow } from './computeDailyRow';
import { computeCityReportData } from './computeCityReportData';
import type { DiscrepanciesByClient } from './types';

type TemplateSlot = { name: string; startTime: string; endTime: string };


/**
 * 바우처 결제 1건이 합계에 더하는 시간(시간 단위). 규칙은 voucherContribution 하나에 있다 —
 * 정상·소급결제만 더하고, 승인취소·매입취소는 제외(0), 인정결제는 0. (테스트를 위해 export)
 */
export function computeVoucherHours(v: VoucherPayment): number {
  return voucherContribution(v).minutes / 60;
}

/**
 * 활동기록 대조용 '하루치 바우처 결제 시간(시간 단위)'. 월 합계·통계와 **같은 규칙**
 * (sumVoucherContribution)으로 더한다. (테스트를 위해 export)
 *
 * ⛔ 취소 행을 같은 시간(분)의 정상결제와 짝지어 둘 다 지우지 않는다(do-not-reintroduce R15).
 * 취소 행은 원결제 행 자체라 제외만 하면 되고, 짝짓기를 하면 같은 시간으로 다시 결제한
 * 소급결제까지 지워져 거짓 '결제누락'이 난다(2026-03-28 운영 사례, ADR-0011).
 * 송영 결제 취소(정상 390분 + 송영 취소 30분)도 취소 행 제외만으로 390분이 된다.
 */
export function computeVoucherComparisonHours(dayVouchers: VoucherPayment[]): number {
  return sumVoucherContribution(dayVouchers).minutes / 60;
}

/** 바우처 결제 1건이 합계에 더하는 금액(원). computeVoucherHours 와 같은 규칙(voucherContribution). */
export function computeVoucherAmount(v: VoucherPayment): number {
  return voucherContribution(v).amount;
}

/** 당사자별 누적 결제 현황 (통계 화면 표시용) */
export interface BeneficiarySettlement {
  beneficiaryName: string;
  /** 누적 환산시간 (net, 소수 1자리) */
  convertedHours: number;
  /** 누적 총금액 (net, 원) */
  totalAmount: number;
  /** 해당 월의 기준시간(총 수급시간). 이름으로 당사자를 못 찾으면 null. (인정결제 기준 달성 판정용) */
  allottedHours?: number | null;
}

/**
 * 바우처 결제 배열을 당사자(대상자명)별로 묶어 누적 환산시간·총금액을 집계한다.
 * 바우처엔 beneficiaryId 가 없어 이름 기준으로 그룹핑하며, computeDiscrepancies 와
 * 동일하게 공백을 제거한 키로 묶는다(표기 차이 흡수). 표시는 첫 등장 원본 이름을 쓴다.
 * 정렬은 누적 총금액 내림차순.
 */
export function aggregateBeneficiarySettlement(vouchers: VoucherPayment[]): BeneficiarySettlement[] {
  const byKey = new Map<string, BeneficiarySettlement>();
  vouchers.forEach(v => {
    const name = String(v.beneficiaryName || '').trim();
    if (!name) return;
    const key = name.replace(/\s/g, '');
    const cur = byKey.get(key) ?? { beneficiaryName: name, convertedHours: 0, totalAmount: 0 };
    cur.convertedHours += computeVoucherHours(v);
    cur.totalAmount += computeVoucherAmount(v);
    byKey.set(key, cur);
  });
  return [...byKey.values()]
    .map(r => ({ ...r, convertedHours: Math.round(r.convertedHours * 10) / 10 }))
    .sort((a, b) => b.totalAmount - a.totalAmount);
}

/** 당사자별 시비 누적 정산 (통계 화면 시비 표 표시용) */
export interface CityBeneficiarySettlement {
  /** 당사자 고유 id (React key·동명이인 식별용) */
  beneficiaryId: string;
  beneficiaryName: string;
  /** 시비 그룹형태 이름 (예: '2인') */
  groupType: string;
  /** 시비 시간 = max(0, 실제 활동기록 총시간 − 국비 배정시간), 소수 1자리 */
  cityHours: number;
  /** 그룹형태 시간당 단가 (원/시간). 설정 누락 시 0. */
  unitPrice: number;
  /** 시비 금액 = cityHours × unitPrice (원) */
  amount: number;
}

/**
 * 당사자별 시비 누적 정산을 집계한다.
 * - 해당 월에 시비 그룹형태가 지정된 당사자만 대상.
 * - 시비 시간 = max(0, 실제 활동기록 총시간 − 국비 배정시간). 초과분이 없으면 제외.
 * - 단가는 그룹형태 설정(effectiveFrom 이력)에서 그룹형태 이름으로 조회. 없으면 0원.
 * activityHoursById: 당사자 id → 해당 월 실제 활동기록 총시간(시간 단위).
 *   (이름 매칭은 동명이인이 있으면 활동시간이 합산되어 오정산되므로 고유 id 로 매칭한다.)
 * 정렬은 시비 금액 내림차순.
 */
export function aggregateCitySettlement(
  beneficiaries: Beneficiary[],
  activityHoursById: Map<string, number>,
  groupTypeSettings: CityGroupTypeSetting[],
  yearMonth: string,
): CityBeneficiarySettlement[] {
  const result: CityBeneficiarySettlement[] = [];
  beneficiaries.forEach(b => {
    const info = getBeneficiaryHoursForMonth(b, yearMonth);
    const groupType = info.cityGroupType;
    if (!groupType) return; // 시비 그룹형태 미지정 → 제외
    const activity = activityHoursById.get(b.id) ?? 0;
    const rawCityHours = activity - info.allottedHours;
    if (rawCityHours <= 0) return; // 국비 초과분 없음 → 제외
    const cityHours = Math.round(rawCityHours * 10) / 10;
    const unitPrice = getGroupTypeRate(groupTypeSettings, yearMonth, groupType) ?? 0;
    const amount = Math.round(cityHours * unitPrice);
    result.push({ beneficiaryId: b.id, beneficiaryName: b.name, groupType, cityHours, unitPrice, amount });
  });
  return result.sort((a, b) => b.amount - a.amount);
}

export interface DiscrepancyContext {
  activeClients: Beneficiary[];
  clientMapByName: Map<string, Beneficiary>;
  matchingsByClient: Map<string, string>;
  daysInMonth: Date[];
  plansByDate: Map<string, ActivityPlan[]>;
  recordsByDate: Map<string, ActivityRecord[]>;
  holidays: Record<string, string>;
  activeTemplate: TemplateSlot[];
  dailyPlanTemplatesData?: DailyPlanTemplate[];
  monthlyActivities: BeneficiaryMonthlyActivity[];
  /** 바우처 결제 내역 (활동 기록지 대조용). P열 시작시간 날짜로 매칭한다. */
  vouchers?: VoucherPayment[];
  /** 결제누락 판정 시 미래 날짜 제외 기준일. 미지정 시 호출 시점 현재. (테스트 주입용) */
  today?: Date;
  /**
   * 그 달의 주말 제외 여부(설정 > 활동계획 기본 설정). 기본 true — 미지정 시 기존처럼 주말을 뺀다.
   * false 면 주말도 운영일이므로 평일과 똑같이 검사한다.
   */
  excludeWeekends?: boolean;
}

export interface ReportDataContext {
  daysInMonth: Date[];
  selectedClient: string;
  plansByDate: Map<string, ActivityPlan[]>;
  recordsByDate: Map<string, ActivityRecord[]>;
  holidays: Record<string, string>;
  activeTemplate: TemplateSlot[];
  matching: ClassMatching | undefined;
  assignedStaff: AppUser | undefined;
  getSlotCategory: (programName: string) => string;
  beneficiaries: Beneficiary[];
  dailyPlanTemplatesData?: DailyPlanTemplate[];
  discrepancies: DiscrepanciesByClient;
  monthlyActivities: BeneficiaryMonthlyActivity[];
  cityHoursSettings: CityHoursSetting[];
  currentMonth: Date;
  /**
   * 그 달의 주말 제외 여부(설정 > 활동계획 기본 설정). 기본 true — 미지정 시 기존처럼 주말을 뺀다.
   * false 면 주말도 운영일이므로 기록이 없어도 기록지에 행을 남긴다.
   */
  excludeWeekends?: boolean;
}

/** 이용자별 바우처-활동기록 불일치 통계 (기존 discrepancies useMemo 본문) */
export function computeDiscrepancies(ctx: DiscrepancyContext): DiscrepanciesByClient {
  const {
    activeClients, clientMapByName, matchingsByClient, daysInMonth,
    plansByDate, recordsByDate, holidays, activeTemplate, dailyPlanTemplatesData, monthlyActivities,
    vouchers = [], today, excludeWeekends = true,
  } = ctx;
    // 결제누락 판정에서 오늘 이후(아직 결제가 일어나지 않은) 계획일을 제외하는 기준.
    const todayStr = format(today ?? new Date(), 'yyyy-MM-dd');

    // 바우처 결제 시간을 (서비스일자 P열 × 이용자)별로 합산한다.
    // 활동 기록지 대조 기준 날짜는 A열(승인일시)이 아니라 P열(시작시간)이다.
    // 합산은 computeVoucherComparisonHours 로 — 월 합계·통계와 같은 규칙(취소 행은 제외만).
    const vouchersByKey = new Map<string, VoucherPayment[]>();
    vouchers.forEach(v => {
      const serviceDate = resolveVoucherServiceDate(v.startTime, v.approvedAt);
      if (!/^\d{4}-\d{2}-\d{2}/.test(serviceDate)) return;
      const client = clientMapByName.get(String(v.beneficiaryName || '').replace(/\s/g, ''));
      if (!client) return;
      const key = `${serviceDate}_${client.id}`;
      const arr = vouchersByKey.get(key);
      if (arr) arr.push(v); else vouchersByKey.set(key, [v]);
    });
    const voucherHoursByKey = new Map<string, number>();
    vouchersByKey.forEach((arr, key) => {
      voucherHoursByKey.set(key, computeVoucherComparisonHours(arr));
    });
    const stats: DiscrepanciesByClient = {};
    activeClients.forEach(c => {
      stats[c.id] = { match: 0, mismatch: 0, missingRecord: 0, missingVoucher: 0, missingPlan: 0, issueDates: [], mismatchDates: [], missingRecordDates: [], missingVoucherDates: [], missingPlanDates: [] };
    });

    const map = new Map<string, { plannedHours: number, activityHours: number, voucherHours: number, clientId: string, isAbsent: boolean }>();

    activeClients.forEach(c => {
      const clientId = c.id;
      const groupName = matchingsByClient.get(clientId);

      daysInMonth.forEach(day => {
        const dateStr = format(day, 'yyyy-MM-dd');
        const key = `${dateStr}_${clientId}`;
        const dayPlans = plansByDate.get(dateStr) || [];
        const dayRecords = recordsByDate.get(dateStr) || [];
        const holidayName = holidays[dateStr];

        const hasRealRecord = dayRecords.some(r => r.beneficiaryId === clientId && r.status === 'completed') ||
                              dayPlans.some(p => p.clientId === clientId && (p.status === 'completed' || p.note));
        // 결석 등록일은 결제누락 대상에서 제외한다 (computeDailyRow 의 결석 판정과 동일 기준).
        const isAbsentDay = dayRecords.some(r => r.beneficiaryId === clientId && r.status === 'absent');

        // 주말 포함 설정(excludeWeekends=false)이면 주말도 평일과 같이 검사한다.
        if (((excludeWeekends && isWeekend(day)) || holidayName) && !hasRealRecord) return;

        let clientTemplate = activeTemplate;
        const beneficiaryActivity = monthlyActivities.find(m => m.beneficiaryId === clientId);
        if (beneficiaryActivity?.dailyPlanTemplateId && dailyPlanTemplatesData) {
          const customTemplate = dailyPlanTemplatesData.find(t => t.id === beneficiaryActivity.dailyPlanTemplateId);
          if (customTemplate && customTemplate.slots) {
            clientTemplate = getSlotsForDate(customTemplate, day);
          }
        }

        let dailyTotal = 0;
        let dailyPlanTotal = 0;
        let hasMissingPlan = false;
        let hasNonAutoSlot = false;
        const consumedIds = new Set<string>();
        clientTemplate.forEach((slotInfo: { name: string, startTime: string, endTime: string }) => {
          const slot = slotInfo.name;
          const record = dayRecords.find(r => r.timeSlot === slot && r.beneficiaryId === clientId);
          const planRecord = dayPlans.find(p => p.timeSlot === slot && p.clientId === clientId);
          const groupPlan = dayPlans.find(p => p.timeSlot === slot && p.group === groupName && !p.clientId);

          if (record?.id) consumedIds.add(record.id);
          if (!record && !groupPlan && !planRecord) return;
          // hidden = '시간별 미이용' 자동 기록. 계획도 없으면 활동·계획 모두 없는 슬롯이므로 건너뛴다.
          // 단, 계획(group/개별)이 있으면 아래 '계획 있음' 판정을 반드시 거쳐야 한다 —
          // 송영만 이용한 날처럼 프로그램 슬롯이 미이용(hidden)이어도 계획은 존재하므로,
          // 여기서 조기 return 하면 hasNonAutoSlot 이 안 잡혀 거짓 계획미비(line 335)가 발생한다.
          const isHidden = record?.status === 'hidden';
          if (isHidden && !groupPlan && !planRecord) return;

          // 개별(1:1) 계획은 program 에, 구버전은 planTitle 에 프로그램명을 담는다 — 둘 다 인정.
          const planProgram = groupPlan?.program || groupPlan?.planTitle || planRecord?.program || planRecord?.planTitle || '';
          const isAutoNamed = slot.includes('송영') || slot.includes('점심');
          if (!isAutoNamed) {
            hasNonAutoSlot = true;
            // 정책: 비자동 슬롯에 계획(group/개별 plan)이 없으면 계획미비(빨강)로 본다.
            // 기록만 있고 계획이 없는 경우(기록 프로그램 유무와 무관)도 포함한다 —
            // off-template 요일(line 188~)의 '기록만 있으면 빨강' 정책과 동일 기준.
            if (!planProgram) {
              hasMissingPlan = true;
            }
          }

          // 시간 집계는 hidden(미이용) 슬롯을 제외한다 — 계획·활동시간 모두 미가산(기존 수치 동작 보존).
          if (isHidden) return;

          const planStartTime = groupPlan?.startTime || planRecord?.startTime || slotInfo.startTime;
          const planEndTime = groupPlan?.endTime || planRecord?.endTime || slotInfo.endTime;
          const recStartTime = record?.startTime || planStartTime;
          const recEndTime = record?.endTime || planEndTime;

          if (planProgram) {
            dailyPlanTotal += calculateDurationHours(planStartTime, planEndTime);
          }
          if (record?.status === 'completed') {
            dailyTotal += calculateDurationHours(recStartTime, recEndTime);
          }
        });

        // 템플릿 슬롯에 잡히지 않은 추가 기록(삽입/분할 조각)도 활동 시간에 가산
        dayRecords.forEach(r => {
          if (r.beneficiaryId !== clientId || r.status === 'hidden' || r.timeSlot === '기타') return;
          if (r.id && consumedIds.has(r.id)) return;
          dailyTotal += getRecordDurationHours(r, clientTemplate);
        });

        // 템플릿 밖 슬롯에 입력된 계획(계획틀 없는 요일의 ad-hoc 계획)도 '비자동 슬롯 계획 있음'으로 인정한다.
        // 이로써 계획을 입력하면 아래 계획미비(빨강) 판정이 해소된다. 기록만 있고 계획이 없는 날은
        // 여기서 잡히지 않으므로 계획미비가 그대로 유지된다(템플릿 슬롯은 위 루프에서 이미 처리).
        const templateSlotNames = new Set(clientTemplate.map(s => s.name));
        dayPlans.forEach(p => {
          if (!p.timeSlot || templateSlotNames.has(p.timeSlot)) return;
          const isClientPlan = p.clientId === clientId || (p.group === groupName && !p.clientId);
          if (!isClientPlan) return;
          const program = p.program || p.planTitle || '';
          if (!program) return;
          if (!p.timeSlot.includes('송영') && !p.timeSlot.includes('점심')) {
            hasNonAutoSlot = true;
          }
          if (p.startTime && p.endTime) {
            dailyPlanTotal += calculateDurationHours(p.startTime, p.endTime);
          }
        });

        // 활동은 있는데(점심/송영 포함) 비자동 슬롯 계획이 전혀 없으면 계획미비
        if (dailyTotal > 0 && !hasNonAutoSlot) {
          hasMissingPlan = true;
        }

        if (hasMissingPlan) {
          stats[clientId].missingPlan++;
          if (!stats[clientId].firstMissingPlanDate) stats[clientId].firstMissingPlanDate = dateStr;
          if (!stats[clientId].issueDates.includes(dateStr)) stats[clientId].issueDates.push(dateStr);
          if (!stats[clientId].missingPlanDates.includes(dateStr)) stats[clientId].missingPlanDates.push(dateStr);
        }

        if (dailyTotal > 0 || dailyPlanTotal > 0) {
          if (!map.has(key)) {
            map.set(key, { plannedHours: 0, activityHours: 0, voucherHours: 0, clientId, isAbsent: false });
          }
          map.get(key)!.activityHours += dailyTotal;
          map.get(key)!.plannedHours += dailyPlanTotal;
          map.get(key)!.voucherHours = voucherHoursByKey.get(key) ?? 0;
          map.get(key)!.isAbsent = isAbsentDay;
        }
      });
    });

    // 시간다름: 바우처 결제 시간(P열 일자별 합산)을 기준으로 대조한다.
    // 활동기록이 있으면 기록 시간, 없으면 계획 시간을 결제 시간과 비교한다.
    // 바우처 미업로드 달은 검사하지 않는다(일지누락·결제누락과 동일 정책).
    const voucherUploaded = vouchers.length > 0;
    Array.from(map.entries()).forEach(([key, r]) => {
      const dateStr = key.split('_')[0];
      // 결제누락: 계획 또는 기록이 있는 날인데 그 서비스일자(P열)에 결제가 없으면 누락으로 본다.
      // 활동기록이 없어 계획만 있는 날도 포함한다(시간다름과 동일 정책 — 미리보기 양식엔
      // 계획이 기록 자리에 표시되므로 결제 없으면 빨강으로 강조). 단, 결석 등록일과
      // 오늘 이후(아직 결제 전) 미래 날짜는 제외한다. 바우처 미업로드 달은 점검하지 않는다.
      const isMissingVoucher =
        voucherUploaded
        && (r.activityHours > 0 || r.plannedHours > 0)
        && r.voucherHours <= 0
        && !r.isAbsent
        && dateStr <= todayStr;

      if (voucherUploaded && r.voucherHours > 0) {
        const base = r.activityHours > 0 ? r.activityHours : r.plannedHours;
        if (Math.abs(base - r.voucherHours) < 1 / 120) {
          // 30초(1/120h) 미만 차이는 일치로 본다 — 10분=1/6h 같은 비십진 분수를 누적
          // 가산하면 합이 수학적으로 같아도 1ULP(≈1.1e-16) 오차가 생겨, 직접 비교(===0)
          // 시 거짓 불일치가 발생한다. 실제 불일치는 최소 5분 단위라 30초 허용은 안전.
          stats[r.clientId].match++;
        } else {
          stats[r.clientId].mismatch++;
          if (!stats[r.clientId].firstMismatchDate) stats[r.clientId].firstMismatchDate = dateStr;
          if (!stats[r.clientId].issueDates.includes(dateStr)) stats[r.clientId].issueDates.push(dateStr);
          if (!stats[r.clientId].mismatchDates.includes(dateStr)) stats[r.clientId].mismatchDates.push(dateStr);
        }
      } else if (!isMissingVoucher) {
        // 미업로드 달이거나 결제누락에 해당하지 않으면 일치로 집계.
        // 단, 결제누락으로 잡히는 날은 match 에 넣지 않는다.
        stats[r.clientId].match++;
      }

      if (isMissingVoucher) {
        stats[r.clientId].missingVoucher++;
        if (!stats[r.clientId].firstMissingVoucherDate) stats[r.clientId].firstMissingVoucherDate = dateStr;
        if (!stats[r.clientId].issueDates.includes(dateStr)) stats[r.clientId].issueDates.push(dateStr);
        if (!stats[r.clientId].missingVoucherDates.includes(dateStr)) stats[r.clientId].missingVoucherDates.push(dateStr);
      }
    });

    // 바우처 역대조: 결제(P열 시작시간 일자)는 있는데 그 날짜에 계획·활동기록이 전혀 없으면 일지누락.
    // 위 map 은 계획·기록이 있는 날만 담으므로, 결제만 있는 날은 여기서 따로 잡아야 한다.
    const monthPrefix = daysInMonth.length > 0 ? format(daysInMonth[0], 'yyyy-MM') : '';
    voucherHoursByKey.forEach((hours, key) => {
      if (hours <= 0) return; // 취소·인정결제만 있어 결제 시간이 0인 날은 제외
      const dateStr = key.slice(0, 10);
      const clientId = key.slice(11);
      if (!dateStr.startsWith(monthPrefix)) return;
      const entry = map.get(key);
      if (entry && (entry.plannedHours > 0 || entry.activityHours > 0)) return;
      const stat = stats[clientId];
      if (!stat) return;
      stat.missingRecord++;
      if (!stat.issueDates.includes(dateStr)) stat.issueDates.push(dateStr);
      if (!stat.missingRecordDates.includes(dateStr)) stat.missingRecordDates.push(dateStr);
    });

    Object.values(stats).forEach(stat => {
      stat.issueDates.sort();
      stat.mismatchDates.sort();
      stat.missingRecordDates.sort();
      stat.missingVoucherDates.sort();
      stat.missingPlanDates.sort();
      // 역대조는 바우처 배열 순서로 쌓이므로 정렬 후 가장 이른 날짜로 확정
      if (stat.missingRecordDates.length > 0) stat.firstMissingRecordDate = stat.missingRecordDates[0];
    });

    return stats;
}

/** 선택된 이용자의 월간 보고서 행/합계 생성 (기존 reportData useMemo 본문) */
export function computeReportData(ctx: ReportDataContext) {
  const {
    daysInMonth, selectedClient, plansByDate, recordsByDate, holidays, activeTemplate,
    matching, assignedStaff, getSlotCategory, beneficiaries, dailyPlanTemplatesData,
    discrepancies, monthlyActivities, cityHoursSettings, currentMonth,
    excludeWeekends = true,
  } = ctx;
    // 등록 직원이 없으면 반편성의 미등록 담당자명(퇴사자 등)을 출력 담당자명으로 사용
    const providerName = assignedStaff?.name || matching?.staffNameOverride || '';
    let tPlanned = 0;
    let tInternal = 0;
    let tExternal = 0;
    let tCoop = 0;
    let tTrans = 0;

    // 주말은 기본 제외하되, 완료된 기록(또는 완료/특이사항 있는 계획)이 있는 날은
    // 공휴일과 같은 규칙으로 포함한다 — 토요일 운영 활동이 기록지 행·합계에서 누락되어
    // 불일치 검사(computeDiscrepancies의 isWeekend 분기)와 모순되던 문제 수정 (2026-06).
    // 주말 포함 설정(excludeWeekends=false)이면 주말도 운영일이므로 기록 유무와 무관하게 넣는다.
    const filteredDays = daysInMonth.filter(day => {
      if (!isWeekend(day)) return true;
      if (!excludeWeekends) return true;
      const dateStr = format(day, 'yyyy-MM-dd');
      const dayRecords = recordsByDate.get(dateStr) || [];
      const dayPlans = plansByDate.get(dateStr) || [];
      return dayRecords.some(r => r.beneficiaryId === selectedClient && r.status === 'completed') ||
             dayPlans.some(p => p.clientId === selectedClient && (p.status === 'completed' || p.note));
    });

    const generatedRows = filteredDays.map(day => {
      const { row, accumulators } = computeDailyRow({
        day, selectedClient, plansByDate, recordsByDate, holidays, activeTemplate,
        matching, providerName, getSlotCategory, dailyPlanTemplatesData,
        monthlyActivities, discrepancies,
      });
      tPlanned += accumulators.tPlanned;
      tInternal += accumulators.tInternal;
      tExternal += accumulators.tExternal;
      tCoop += accumulators.tCoop;
      tTrans += accumulators.tTrans;
      return row;
    });

    const tActivity = tInternal + tExternal + tCoop + tTrans;
    const pTime = tInternal + tExternal + tCoop;

    const currentMonthlyActivity = monthlyActivities.find(m => m.beneficiaryId === selectedClient);
    const reducedHoursReason = currentMonthlyActivity?.reducedHoursReason || '';

    // === 시비 적용자: 슬롯을 국비/시비로 분할 + 카테고리×재원 합계 산출 ===
    const cityReportData = computeCityReportData({
      generatedRows, selectedClient, beneficiaries, monthlyActivities,
      cityHoursSettings, currentMonth, tPlanned, reducedHoursReason,
    });

    return {
      rows: generatedRows,
      totalPlannedTime: tPlanned,
      totalInternalTime: tInternal,
      totalExternalTime: tExternal,
      totalCoopTime: tCoop,
      totalTransTime: tTrans,
      totalActivityTime: tActivity,
      programTime: pTime,
      reducedHoursReason,
      cityReportData,
    };
}
