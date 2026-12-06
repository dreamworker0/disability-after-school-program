/**
 * monthlyOrgData — 월별 조직 데이터 일괄 페칭 헬퍼
 *
 * 여러 화면(활동기록/활동계획/바우처/월간보고서/오늘 대시보드/엑셀 업로드)이 같은
 * 조직·월 단위 데이터 블록을 각자 독립적으로 가져오던 중복을 제거한다.
 *
 * - 요청한 블록만 **단일 Promise.all** 로 병렬 페칭한다(순차 await 제거).
 * - 공휴일(공공 API)+커스텀 휴일 병합을 한 곳에서 처리한다.
 * - 원천 함수가 컨버터로 이미 안전 파싱하므로 여기서는 추가 파싱하지 않는다.
 *
 * 필터링(isActive/disabledAt 등)·상태 관리·refetch 는 각 소비처가 그대로 담당한다.
 * 이 헬퍼는 "어떤 블록을 병렬로 가져올지"만 책임진다.
 */
import { getActivityPlansByMonth } from './activityPlans';
import { getActivityRecordsByMonth } from './activityRecords';
import { getBeneficiaries } from './beneficiaries';
import { getClassMatchings } from './classMatchings';
import { getPrograms } from './programs';
import { getOrganizationMembers } from './users';
import { getOrganization } from './organizations';
import { getDailyPlanTemplates } from './dailyPlanTemplates';
import { getBeneficiaryMonthlyActivitiesByMonth } from './beneficiaryMonthlyActivities';
import { getCityHoursSettings } from './cityHoursSettings';
import { getScheduleSettings } from './scheduleSettings';
import { getVoucherPaymentsByYearMonth } from './voucherPayments';
import { getCustomHolidays } from './holidays';
import { fetchPublicHolidays } from '../holidayApi';
import { storeSnapshot } from './monthlyOrgDataSnapshot';

import type { ActivityPlan } from '../../types/activityPlan';
import type { ActivityRecord } from '../../types/activityRecord';
import type { Beneficiary } from '../../types/beneficiary';
import type { ClassMatching } from '../../types/classMatching';
import type { Program } from '../../types/program';
import type { User } from '../../types/user';
import type { Organization } from '../../types/organization';
import type { DailyPlanTemplate } from '../../types/dailyPlanTemplate';
import type { BeneficiaryMonthlyActivity } from '../../types/beneficiaryMonthlyActivity';
import type { CityHoursSetting } from '../../types/cityHoursSetting';
import type { ScheduleSetting } from '../../types/scheduleSetting';
import type { VoucherPayment } from '../../types/voucherPayment';

/** 가져올 데이터 블록 선택 옵션 (요청한 블록만 페칭/반환된다) */
export interface MonthlyOrgDataOptions {
  plans?: boolean;
  records?: boolean;
  beneficiaries?: boolean;
  classMatchings?: boolean;
  programs?: boolean;
  members?: boolean;
  /** 공공 API 공휴일만으로 holidays 맵 구성 */
  publicHolidays?: boolean;
  /** 커스텀 휴일까지 병합 (publicHolidays 도 자동 포함) */
  customHolidays?: boolean;
  organization?: boolean;
  templates?: boolean;
  monthlyActivities?: boolean;
  cityHours?: boolean;
  /** 주말·공휴일 제외 설정 이력 (월 무관 전체 이력) */
  scheduleSettings?: boolean;
  /** 바우처 결제 내역 (활동 기록지 대조용) */
  vouchers?: boolean;
}

/** 요청한 블록만 정의된다. 정의되지 않은 필드는 요청하지 않은 것이다. */
export interface MonthlyOrgData {
  plans?: ActivityPlan[];
  records?: ActivityRecord[];
  beneficiaries?: Beneficiary[];
  classMatchings?: ClassMatching[];
  programs?: Program[];
  members?: User[];
  /** 'YYYY-MM-DD' → 휴일명 */
  holidays?: Record<string, string>;
  organization?: Organization | null;
  templates?: DailyPlanTemplate[];
  monthlyActivities?: BeneficiaryMonthlyActivity[];
  cityHoursSettings?: CityHoursSetting[];
  scheduleSettings?: ScheduleSetting[];
  vouchers?: VoucherPayment[];
}

// ---------------------------------------------------------------------------
// 마지막 페칭 결과 스냅샷 (stale-while-revalidate 용)
//
// 저장소 자체는 `monthlyOrgDataSnapshot.ts` 에 있다 — 개별 도메인 저장 함수가
// 자기 쓰기 직후 스냅샷을 비울 수 있어야 하는데, 이 파일은 그 도메인 모듈들을
// import 하므로 여기 두면 순환 참조가 된다. 소비처 호환을 위해 그대로 재수출한다.
// ---------------------------------------------------------------------------
export {
  peekMonthlyOrgData,
  clearMonthlyOrgDataSnapshots,
  invalidateMonthlyOrgDataSnapshot,
} from './monthlyOrgDataSnapshot';

/**
 * 월별 조직 데이터를 옵션에 명시된 블록만 병렬로 가져온다.
 * @param orgId 조직 ID
 * @param yearMonth 'YYYY-MM'
 * @param fetchOpts.source 'cache' 면 대용량 블록(plans·records)을 Firestore 로컬(IndexedDB)
 *   캐시에서만 읽는다 — 콜드 로딩의 첫 화면용. 캐시 결과는 최신이 아닐 수 있으므로
 *   메모리 스냅샷에 저장하지 않으며, 호출 측은 반드시 서버 페칭으로 후속 갱신해야 한다.
 */
export async function fetchMonthlyOrgData(
  orgId: string,
  yearMonth: string,
  options: MonthlyOrgDataOptions,
  fetchOpts?: { source?: 'server' | 'cache' },
): Promise<MonthlyOrgData> {
  const year = parseInt(yearMonth.slice(0, 4), 10);
  const wantHolidays = options.publicHolidays || options.customHolidays;
  const fromCache = fetchOpts?.source === 'cache';

  const [
    plans,
    records,
    beneficiaries,
    classMatchings,
    programs,
    members,
    organization,
    templates,
    monthlyActivities,
    cityHoursSettings,
    scheduleSettings,
    vouchers,
    publicHolidays,
    customHolidays,
  ] = await Promise.all([
    options.plans ? (fromCache ? getActivityPlansByMonth(orgId, yearMonth, { fromCache: true }) : getActivityPlansByMonth(orgId, yearMonth)) : undefined,
    options.records ? (fromCache ? getActivityRecordsByMonth(orgId, yearMonth, { fromCache: true }) : getActivityRecordsByMonth(orgId, yearMonth)) : undefined,
    options.beneficiaries ? getBeneficiaries(orgId) : undefined,
    options.classMatchings ? getClassMatchings(orgId, yearMonth) : undefined,
    options.programs ? getPrograms(orgId) : undefined,
    options.members ? getOrganizationMembers(orgId) : undefined,
    options.organization ? getOrganization(orgId) : undefined,
    options.templates ? getDailyPlanTemplates(orgId) : undefined,
    options.monthlyActivities ? getBeneficiaryMonthlyActivitiesByMonth(orgId, yearMonth) : undefined,
    options.cityHours ? getCityHoursSettings(orgId) : undefined,
    options.scheduleSettings ? getScheduleSettings(orgId) : undefined,
    options.vouchers ? getVoucherPaymentsByYearMonth(orgId, yearMonth) : undefined,
    wantHolidays ? fetchPublicHolidays(year) : undefined,
    options.customHolidays ? getCustomHolidays(orgId) : undefined,
  ]);

  const result: MonthlyOrgData = {};
  if (options.plans) result.plans = plans;
  if (options.records) result.records = records;
  if (options.beneficiaries) result.beneficiaries = beneficiaries;
  if (options.classMatchings) result.classMatchings = classMatchings;
  if (options.programs) result.programs = programs;
  if (options.members) result.members = members as unknown as User[];
  if (options.organization) result.organization = organization ?? null;
  if (options.templates) result.templates = templates;
  if (options.monthlyActivities) result.monthlyActivities = monthlyActivities;
  if (options.cityHours) result.cityHoursSettings = cityHoursSettings;
  if (options.scheduleSettings) result.scheduleSettings = scheduleSettings;
  if (options.vouchers) result.vouchers = vouchers;

  if (wantHolidays) {
    const map: Record<string, string> = { ...(publicHolidays ?? {}) };
    if (options.customHolidays && customHolidays) {
      customHolidays.forEach(h => { map[h.date] = h.name; });
    }
    result.holidays = map;
  }

  // 캐시 모드 결과는 최신이 아닐 수 있으므로 스냅샷(SWR용 메모리 캐시)에 저장하지 않는다.
  if (!fromCache) storeSnapshot(orgId, yearMonth, options, result);
  return result;
}
