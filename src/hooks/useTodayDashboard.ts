import { useState, useEffect, useCallback } from 'react';
import { useAuth } from './useAuth';
import { format } from 'date-fns';
import { fetchMonthlyOrgData } from '../lib/firestore/monthlyOrgData';
import type { ActivityPlan } from '../types/activityPlan';
import type { Beneficiary } from '../types/beneficiary';
import type { ClassMatching } from '../types/classMatching';
import type { ActivityRecord } from '../types/activityRecord';
import type { DailyPlanTemplate } from '../types/dailyPlanTemplate';
import type { BeneficiaryMonthlyActivity } from '../types/beneficiaryMonthlyActivity';
import { getActivityRecordsByBeneficiariesAndDate } from '../lib/firestore/activityRecords';
import { getOrganizationMembers } from '../lib/firestore/users';
import { getCustomHolidays } from '../lib/firestore/holidays';
import type { ScheduleSetting } from '../types/scheduleSetting';
import { toast } from '../lib/toast';
import { logger } from '../lib/logger';

const membersCache: Record<string, { data: Awaited<ReturnType<typeof getOrganizationMembers>>, timestamp: number }> = {};
const CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes

/**
 * 운영일 판정에 필요한 기관 설정. 다른 화면(활동계획·활동기록)과 같은 기준으로
 * `resolveExclusionSettings` 에 넘긴다 — 주말 운영 기관을 주말 휴무로 보지 않도록.
 */
export interface TodayWorkingDayConfig {
  /** 일정 설정 이력 (설정 > 활동계획 기본 설정) */
  scheduleSettings: ScheduleSetting[];
  /** 이력이 없을 때 쓰는 기관 문서의 레거시 필드 */
  orgFallback: { excludeWeekends?: boolean; excludeHolidays?: boolean };
  /** 기관 커스텀 휴일 (YYYY-MM-DD → 이름) — 공휴일 설정과 무관하게 항상 휴일 */
  customHolidays: Record<string, string>;
}
let cacheOwnerUid: string | undefined; // 캐시를 채운 세션(uid) — 계정 전환 시 이전 세션 데이터 폐기용

async function getCachedMembers(orgId: string, ownerUid: string) {
  // 로그아웃/계정 전환으로 세션(uid)이 바뀌면 이전 세션의 모듈 캐시를 즉시 폐기해 stale 데이터가 남지 않게 한다.
  if (cacheOwnerUid !== ownerUid) {
    for (const k of Object.keys(membersCache)) delete membersCache[k];
    cacheOwnerUid = ownerUid;
  }
  const nowMs = Date.now();
  if (membersCache[orgId] && (nowMs - membersCache[orgId].timestamp) < CACHE_TTL_MS) {
    return membersCache[orgId].data;
  }
  const members = await getOrganizationMembers(orgId);
  membersCache[orgId] = { data: members, timestamp: nowMs };
  return members;
}

export function useTodayDashboard(targetDate: Date = new Date()) {
  const { userData } = useAuth();
  const [isLoading, setIsLoading] = useState(true);
  const [plans, setPlans] = useState<ActivityPlan[]>([]);
  const [beneficiaries, setBeneficiaries] = useState<Record<string, Beneficiary>>({});
  const [myMatchings, setMyMatchings] = useState<ClassMatching[]>([]);
  const [myGroups, setMyGroups] = useState<string[]>([]);
  const [todayRecords, setTodayRecords] = useState<ActivityRecord[]>([]);
  const [holidays, setHolidays] = useState<Record<string, string>>({});
  const [templates, setTemplates] = useState<DailyPlanTemplate[]>([]);
  const [employees, setEmployees] = useState<Record<string, string>>({});
  const [monthlyActivities, setMonthlyActivities] = useState<BeneficiaryMonthlyActivity[]>([]);
  const [workingDayConfig, setWorkingDayConfig] = useState<TodayWorkingDayConfig>({
    scheduleSettings: [], orgFallback: {}, customHolidays: {},
  });

  const targetDateStr = format(targetDate, 'yyyy-MM-dd');

  const fetchData = useCallback(async () => {
    const userId = userData?.id;
    
    if (!userData?.organizationId || !userId) {
      setIsLoading(false);
      return;
    }
    try {
      setIsLoading(true);
      const todayStr = targetDateStr;
      const yearMonthStr = targetDateStr.substring(0, 7);
      
      // members 는 대시보드 전용 5분 캐시(getCachedMembers)를 유지하기 위해 헬퍼와 분리해 병렬 실행한다.
      // 단, users 컬렉션 전체 조회는 admin/superAdmin만 가능(firestore.rules) — employee는
      // 본인 문서만 읽을 수 있으므로 멤버 조회를 건너뛴다. 작성자명 표시는 빈 맵이어도
      // BeneficiaryList 가 '나'/'타 직원' 으로 안전하게 폴백한다.
      const canReadMembers = userData.role === 'admin' || userData.role === 'superAdmin';
      const [data, members, customHolidayList] = await Promise.all([
        fetchMonthlyOrgData(userData.organizationId, yearMonthStr, {
          plans: true,
          beneficiaries: true,
          classMatchings: true,
          publicHolidays: true,
          templates: true,
          monthlyActivities: true,
          // 운영일 판정용 — 주말/공휴일 제외 여부는 기관 설정을 따른다
          organization: true,
          scheduleSettings: true,
        }),
        canReadMembers ? getCachedMembers(userData.organizationId, userId) : Promise.resolve([]),
        // 커스텀 휴일은 공휴일 맵(holidays)과 따로 받는다 — 공휴일을 운영하는 기관
        // (excludeHolidays=false)도 커스텀 휴일은 쉬므로 둘을 구분해야 한다.
        // 부가 정보라 실패해도 대시보드는 띄운다.
        getCustomHolidays(userData.organizationId).catch((err: unknown) => {
          logger.warn('[useTodayDashboard] 커스텀 휴일 조회 실패 — 공휴일만으로 판정', err);
          return [];
        }),
      ]);
      const allPlans = data.plans ?? [];
      const benList = data.beneficiaries ?? [];
      const matchings = data.classMatchings ?? [];
      const holidayMap = data.holidays ?? {};
      const templateList = data.templates ?? [];
      const monthlyActs = data.monthlyActivities ?? [];

      setTemplates(templateList);
      setHolidays(holidayMap);
      setMonthlyActivities(monthlyActs);
      const customHolidayMap: Record<string, string> = {};
      customHolidayList.forEach(h => { if (h.date) customHolidayMap[h.date] = h.name; });
      setWorkingDayConfig({
        scheduleSettings: data.scheduleSettings ?? [],
        orgFallback: {
          excludeWeekends: data.organization?.excludeWeekends,
          excludeHolidays: data.organization?.excludeHolidays,
        },
        customHolidays: customHolidayMap,
      });

      const empMap: Record<string, string> = {};
      members.forEach(m => {
        empMap[m.uid || m.id || ''] = m.name;
      });
      setEmployees(empMap);

      // 내가 담당하는 반에 속한 이용자 ID 목록 추출 (먼저 계산)
      const myGroupSetEarly = new Set<string>();
      matchings.forEach(m => {
        if (!m.group) return;
        const ids: string[] = (m.staffIds && m.staffIds.length > 0)
          ? m.staffIds
          : (m.staffId ? [m.staffId] : []);
        if (ids.includes(userId)) myGroupSetEarly.add(m.group);
      });
      const myGroupsEarly = Array.from(myGroupSetEarly);
      const myBeneficiaryIds = matchings
        .filter(m => m.group && myGroupsEarly.includes(m.group))
        .map(m => m.beneficiaryId)
        .filter((id, idx, arr) => arr.indexOf(id) === idx); // 중복 제거

      // 같은 반 이용자 전체 기록 조회 (날짜 기준)
      // 인덱스 빌드 중(failed-precondition)이면 빈 배열로 폴백
      let groupRecords: Awaited<ReturnType<typeof getActivityRecordsByBeneficiariesAndDate>> = [];
      try {
        groupRecords = await getActivityRecordsByBeneficiariesAndDate(
          userData.organizationId,
          myBeneficiaryIds,
          todayStr
        );
      } catch (indexErr: unknown) {
        const msg = indexErr instanceof Error ? indexErr.message : String(indexErr);
        if (msg.includes('currently building') || msg.includes('requires an index')) {
          // 인덱스 빌드 중 — 조용히 무시하고 빈 배열 유지
          console.info('[useTodayDashboard] 인덱스 빌드 중 — 활동 기록 조회 스킵 (잠시 후 자동 해결)');
        } else {
          throw indexErr; // 다른 에러는 그대로 던짐
        }
      }
      setTodayRecords(groupRecords);

      const benMap = benList.reduce((acc, b) => {
        acc[b.id] = b;
        return acc;
      }, {} as Record<string, Beneficiary>);
      setBeneficiaries(benMap);

      // 직원이 담당하는 반(group) 목록 추출
      // staffIds 배열(복수 담당인력)을 우선 확인하고, 없으면 staffId 단일값으로 폴백
      // 반의 이용자 중 한 명이라도 해당 직원이 staffIds에 포함되어 있으면 그 반의 담당자로 판단
      const myGroupSet = new Set<string>();
      matchings.forEach(m => {
        if (!m.group) return;
        // staffIds 배열 우선
        const ids: string[] = (m.staffIds && m.staffIds.length > 0)
          ? m.staffIds
          : (m.staffId ? [m.staffId] : []);
        if (ids.includes(userId)) {
          myGroupSet.add(m.group);
        }
      });
      const myGroups = Array.from(myGroupSet);

      // 활동 계획 필터링: 내가 직접 담당자(staffUid)로 지정되었거나, 내가 담당하는 반(group)의 일정인 경우
      const todayPlans = allPlans.filter(p => 
        p.date === todayStr && 
        (p.staffUid === userId || (p.group && myGroups.includes(p.group)))
      );
      
      // 커스텀 정렬: 지정된 timeSlot 우선 정렬 후 startTime 정렬
      const timeSlotOrder = [
        '송영1',
        '오전프',
        '점심',
        '오후프1',
        '오후프2',
        '송영2'
      ];
      
      todayPlans.sort((a, b) => {
        const indexA = timeSlotOrder.indexOf(a.timeSlot || '');
        const indexB = timeSlotOrder.indexOf(b.timeSlot || '');
        
        if (indexA !== -1 && indexB !== -1) {
          if (indexA !== indexB) return indexA - indexB;
        } else if (indexA !== -1) {
          return -1;
        } else if (indexB !== -1) {
          return 1;
        }
        
        return (a.startTime || '').localeCompare(b.startTime || '');
      });

      setPlans(todayPlans);

      // 1. 내가 담당하는 반(group)에 속한 경우 (해당 반 전체 포함)
      // 2. 반이 배정되지 않은(미배정) 경우에 한하여, 개별적으로 내 uid/id가 staffId로 지정된 경우 포함
      // 이렇게 해야 다른 반(예: C반)에 소속된 특정 이용자에게 과거 담당자 ID가 남아있어 내 화면에 뜨는 버그를 방지할 수 있습니다.
      const mine = matchings.filter(m => 
        (m.group && myGroups.includes(m.group)) || 
        (!m.group && m.staffId === userId)
      );
      
      setMyMatchings(mine);
      setMyGroups(myGroups);

    } catch (err) {
      logger.error(err);
      toast.error('오류가 발생했습니다.');
    } finally {
      setIsLoading(false);
    }
  }, [userData, targetDateStr]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  return { isLoading, plans, beneficiaries, myMatchings, myGroups, todayRecords, holidays, workingDayConfig, templates, employees, monthlyActivities, refresh: fetchData, fetchedDateStr: targetDateStr };
}
