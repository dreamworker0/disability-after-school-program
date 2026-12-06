import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { useAuth } from './useAuth';
import { getBeneficiaries } from '../lib/firestore/beneficiaries';
import { getOrganizationMembers, getOrganization } from '../lib/firestore';
import { getClassMatchings, saveClassMatchingsAndGroups } from '../lib/firestore/classMatchings';
import { getBeneficiaryMonthlyActivitiesByMonth } from '../lib/firestore/beneficiaryMonthlyActivities';
import { getDailyPlanTemplates } from '../lib/firestore/dailyPlanTemplates';
import { getScheduleSettings } from '../lib/firestore/scheduleSettings';
import { getCustomHolidays } from '../lib/firestore/holidays';
import { fetchPublicHolidays } from '../lib/holidayApi';
import { isWorkingDay, resolveDefaultPlanDate } from '../lib/utils/workingDayUtils';
import { getGroupsForYearMonth } from '../lib/groupHistory';
import { toLocalDateStr } from '../lib/dateUtils';
import { isTerminatedBeforeMonth } from '../lib/beneficiaryPeriod';
import { DELETED_BENEFICIARY_LABEL } from '../lib/beneficiaryUtils';
import type { Beneficiary } from '../types/beneficiary';
import type { DailyPlanTemplate } from '../types/dailyPlanTemplate';
import type { User } from '../types/user';
import type { Organization } from '../types/organization';
import { hasClassMatchingContent, type ClassMatching } from '../types/classMatching';
import type { BeneficiaryMonthlyActivity } from '../types/beneficiaryMonthlyActivity';
import type { ScheduleSetting } from '../types/scheduleSetting';
import toast from '../lib/toast';
import { logger } from '../lib/logger';

export function useClassMatchingManager() {
  const { userData } = useAuth();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [beneficiaries, setBeneficiaries] = useState<Beneficiary[]>([]);
  const [staffs, setStaffs] = useState<User[]>([]);
  const [groups, setGroups] = useState<string[]>([]);
  const [organization, setOrganization] = useState<Organization | null>(null);
  const [groupHistory, setGroupHistory] = useState<{ yearMonth: string; groups: string[] }[]>([]);
  const [matchings, setMatchings] = useState<ClassMatching[]>([]);
  const [savedMatchings, setSavedMatchings] = useState<ClassMatching[]>([]); // 저장된 스냅샷
  // 반 목록도 화면의 편집 대상이므로 스냅샷을 따로 들고 dirty 판정에 포함한다.
  // (빠져 있으면 반을 추가/삭제만 한 변경이 '미저장' 표시 없이 조용히 사라진다)
  const [savedGroups, setSavedGroups] = useState<string[]>([]);
  const [deletedMatchingIds, setDeletedMatchingIds] = useState<string[]>([]);
  // 이용자 문서가 사라진(삭제된) 매칭 — 화면에서 감추고 다음 저장 때 함께 정리한다.
  const [orphanMatchingIds, setOrphanMatchingIds] = useState<string[]>([]);
  // 전월에서 '내용 있는' 매칭을 이월해 만든 temp- 행의 ID. 행 자체에 플래그를 달면
  // saveClassMatchingsAndGroups 가 객체를 통째로 set 하므로 Firestore 에 새어 나간다 —
  // 그래서 화면 전용 상태로 따로 들고 있는다.
  const [carriedTempIds, setCarriedTempIds] = useState<Set<string>>(() => new Set());

  const today = new Date();
  const [selectedYear, setSelectedYear] = useState(today.getFullYear());
  const [selectedMonth, setSelectedMonth] = useState(today.getMonth() + 1);
  const yearMonth = `${selectedYear}-${String(selectedMonth).padStart(2, '0')}`;

  // Group Manager
  const [isGroupManagerOpen, setIsGroupManagerOpen] = useState(false);
  const [localGroups, setLocalGroups] = useState<string[]>([]);

  // 미배정 영역 이용자 검색
  const [unassignedSearch, setUnassignedSearch] = useState('');

  // 당사자 수정 모달
  const [editingBeneficiary, setEditingBeneficiary] = useState<Beneficiary | null>(null);
  const [templates, setTemplates] = useState<DailyPlanTemplate[]>([]);
  const [monthlyActivities, setMonthlyActivities] = useState<BeneficiaryMonthlyActivity[]>([]);

  // 반별 일정 입력 패널
  const [selectedGroupForPlan, setSelectedGroupForPlan] = useState<string | null>(null);
  const todayStr = toLocalDateStr();
  const [planDate, setPlanDate] = useState<string>(todayStr);

  // 운영일 판정 재료 — 기관의 주말·공휴일 제외 설정 + 커스텀 휴일 + 법정 공휴일.
  // 주말만 보고 판단하면 공휴일에 또 빈 화면이 뜨고, 주말에도 운영하는 기관을 잘못 옮긴다.
  const [scheduleSettings, setScheduleSettings] = useState<ScheduleSetting[]>([]);
  const [customHolidayDates, setCustomHolidayDates] = useState<string[]>([]);
  const [publicHolidayDates, setPublicHolidayDates] = useState<string[]>([]);
  /** 휴일 정보를 성공적으로 받은 연도. 공휴일은 연 단위라, 연도를 넘긴 직후에는
   *  아직 새 해의 공휴일이 오지 않았다 — 그 사이에 지난해 목록으로 보정하지 않도록 연도로 추적한다. */
  const [holidaysLoadedYear, setHolidaysLoadedYear] = useState<number | null>(null);
  const holidaysLoaded = holidaysLoadedYear === selectedYear;
  /** 오늘이 운영일이 아니라 최근 운영일로 열었는가 (안내 배너 표시 조건) */
  const [planDateAutoMoved, setPlanDateAutoMoved] = useState(false);
  /** 사용자가 직접 고른 날짜 (자동 보정 후에는 null). 보고 있는 달 안의 날짜일 때만
   *  자동 보정이 끼어들지 않는다 — 달 단위로만 기억하면 A달 선택 → B달 이동(자동) →
   *  A달 복귀 시 B달 날짜가 그대로 남아 A달을 보면서 B달 계획을 읽고 저장하게 된다. */
  const manualPlanDateRef = useRef<string | null>(null);

  const fetchData = async () => {
    if (!userData?.organizationId) return;
    setLoading(true);
    try {
      const [y, m] = yearMonth.split('-');
      let prevY = parseInt(y);
      let prevM = parseInt(m) - 1;
      if (prevM === 0) { prevY -= 1; prevM = 12; }
      const prevYearMonth = `${prevY}-${String(prevM).padStart(2, '0')}`;

      const [benData, staffData, orgData, matchingData, prevMatchingData, monthlyActs] = await Promise.all([
        getBeneficiaries(userData.organizationId),
        getOrganizationMembers(userData.organizationId),
        getOrganization(userData.organizationId),
        getClassMatchings(userData.organizationId, yearMonth),
        getClassMatchings(userData.organizationId, prevYearMonth),
        getBeneficiaryMonthlyActivitiesByMonth(userData.organizationId, yearMonth),
      ]);

      setBeneficiaries(benData);
      // 칩 이름 해석을 위해 퇴사·비활성·휴직자를 포함한 전체 멤버를 보관한다.
      // (새 담당자로 "배정 가능한" 후보는 아래 assignableStaffs에서 재직자만 추린다)
      setStaffs(staffData.filter(s => s.role !== 'superAdmin') as User[]);
      if (orgData) {
        setOrganization(orgData as Organization);
        const orgGroups = getGroupsForYearMonth(orgData as Organization, yearMonth);
        setGroups(orgGroups);
        setSavedGroups(orgGroups);
        setGroupHistory((orgData as Organization).groupHistory || []);
      }
      const tmplData = await getDailyPlanTemplates(userData.organizationId);
      setTemplates(tmplData);
      setMonthlyActivities(monthlyActs);

      const activeBeneficiaries = benData.filter(b => {
        if (!b.isActive) return false;
        // 종결월이 지난 당사자는 그 이후 달의 매칭 대상이 아니다.
        if (isTerminatedBeforeMonth(b, yearMonth)) return false;
        if (!b.registrationDate) return true;
        return b.registrationDate.substring(0, 7) <= yearMonth;
      });

      const nextCarriedIds = new Set<string>();
      const allMatchings = activeBeneficiaries.map(ben => {
        const existing = matchingData.find(m => m.beneficiaryId === ben.id);
        if (existing) return existing;
        const prev = prevMatchingData.find(m => m.beneficiaryId === ben.id);
        if (prev) {
          const carried = { ...prev, id: `temp-${Date.now()}-${ben.id}-${Math.random().toString(36).substring(2,9)}`, yearMonth, createdAt: toLocalDateStr() } as ClassMatching;
          // 전월 배정이 실제로 있었던 행은 이번 달에 비워도(미배정/반 삭제) 저장해야 한다.
          // 안 그러면 이번 달 문서가 없어 다음 조회 때 전월 배정이 다시 이월돼 되살아난다.
          if (hasClassMatchingContent(prev)) nextCarriedIds.add(carried.id);
          return carried;
        }
        return { id: `temp-${Date.now()}-${ben.id}-${Math.random().toString(36).substring(2,9)}`, organizationId: userData.organizationId, yearMonth, group: '', beneficiaryId: ben.id, staffId: '', reasonForReducedHours: '', authorName: userData.name || userData.email || '', createdAt: toLocalDateStr() } as ClassMatching;
      });

      // 이용자 문서 자체가 없는 매칭 = 이용자 삭제 후 남은 고아 데이터.
      // 표시하면 이름을 해석할 수 없어 문서 ID가 그대로 노출되므로 목록에서 제외하고,
      // 다음 저장 시 함께 삭제되도록 별도 목록에 모아 둔다.
      const benIds = new Set(benData.map(b => b.id));
      const orphans = matchingData.filter(m => !benIds.has(m.beneficiaryId));
      if (orphans.length > 0) {
        logger.warn(`[cleanup] 삭제된 이용자의 반별 매칭 ${orphans.length}건 발견 (${yearMonth}) — 저장 시 정리됩니다.`);
      }
      // 안전장치: 이용자가 0명인데 매칭이 남아 있으면 조회 이상일 수 있으므로 삭제 대상에 넣지 않는다.
      // (고아 정리는 되돌릴 수 없다 — 확신이 없으면 지우지 않는 쪽으로 실패한다)
      const canPurgeOrphans = benData.length > 0;
      setOrphanMatchingIds(
        canPurgeOrphans ? orphans.map(m => m.id).filter(id => id && !id.startsWith('temp-')) : []
      );

      const inactiveMatchings = matchingData.filter(m => {
        if (activeBeneficiaries.some(b => b.id === m.beneficiaryId)) return false;
        const ben = benData.find(b => b.id === m.beneficiaryId);
        if (!ben) return false; // 삭제된 이용자의 고아 매칭
        if (ben.registrationDate && ben.registrationDate.substring(0, 7) > yearMonth) return false;
        // 종결월이 지난 당사자의 잔여 매칭도 노출하지 않는다.
        if (isTerminatedBeforeMonth(ben, yearMonth)) return false;
        return true;
      });

      const finalMatchings = [...allMatchings, ...inactiveMatchings];
      setCarriedTempIds(nextCarriedIds);
      setMatchings(finalMatchings);
      setSavedMatchings(JSON.parse(JSON.stringify(finalMatchings))); // 깊은 복사 스냅샷
      setDeletedMatchingIds([]);
    } catch (error) {
      logger.error('Error in ClassMatching fetchData', error);
      toast.error('데이터를 불러오는데 실패했습니다.');
    } finally {
      setLoading(false);
    }
  };

  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { fetchData(); }, [userData?.organizationId, yearMonth]);

  // 운영일 판정 재료 로드. fetchData 와 분리한 이유: 설정 이력·커스텀 휴일은 월과 무관한
  // 전체 이력이고 공휴일은 연 단위라, 달을 넘길 때마다 다시 받을 이유가 없다.
  useEffect(() => {
    const orgId = userData?.organizationId;
    if (!orgId) return;
    let cancelled = false;
    (async () => {
      try {
        const [settings, customs, publics] = await Promise.all([
          getScheduleSettings(orgId),
          getCustomHolidays(orgId),
          fetchPublicHolidays(selectedYear),
        ]);
        if (cancelled) return;
        setScheduleSettings(settings);
        setCustomHolidayDates(customs.map(h => h.date));
        setPublicHolidayDates(Object.keys(publics ?? {}));
        // 성공했을 때만 켠다. 실패한 채로 켜면 불완전한 정보로 날짜를 옮기게 된다 —
        // 그럴 바에는 오늘 그대로 두는 편이 낫다(사용자가 직접 고르면 되므로).
        setHolidaysLoadedYear(selectedYear);
      } catch (err) {
        logger.error('운영일 판정용 휴일 정보 로드 실패 — 기본 날짜 보정을 건너뜁니다', err);
      }
    })();
    return () => { cancelled = true; };
  }, [userData?.organizationId, selectedYear]);

  // 설정 이력이 없는 달은 기관 문서의 레거시 주말·공휴일 필드로 폴백한다 —
  // 활동계획·활동기록 화면(resolveExclusionSettings)과 같은 기준이어야 화면마다 운영일이 어긋나지 않는다.
  const orgExcludeWeekends = organization?.excludeWeekends;
  const orgExcludeHolidays = organization?.excludeHolidays;
  const orgExclusionFallback = useMemo(
    () => ({ excludeWeekends: orgExcludeWeekends, excludeHolidays: orgExcludeHolidays }),
    [orgExcludeWeekends, orgExcludeHolidays],
  );

  /** 이 날짜가 기관의 운영일인가 (설정 이력→기관 문서 폴백 + 커스텀 휴일 + 법정 공휴일 기준) */
  const isOperatingDay = useCallback(
    (dateStr: string) => isWorkingDay(dateStr, scheduleSettings, customHolidayDates, publicHolidayDates, orgExclusionFallback),
    [scheduleSettings, customHolidayDates, publicHolidayDates, orgExclusionFallback],
  );

  // 보고 있는 달의 기본 날짜를 운영일로 맞춘다. 사용자가 그 달 안의 날짜를 직접 고른
  // 뒤에는 끼어들지 않는다. 달을 바꾸면 그 달 기준으로 다시 고른다.
  // 기관 문서(폴백 설정)를 받는 중에는 기다린다 — 기본값으로 먼저 옮겼다가 되돌리지 않도록.
  useEffect(() => {
    if (!holidaysLoaded || loading) return;
    const manual = manualPlanDateRef.current;
    if (manual && manual.slice(0, 7) === yearMonth) return;
    const next = resolveDefaultPlanDate(yearMonth, todayStr, isOperatingDay);
    manualPlanDateRef.current = null;
    setPlanDate(next);
    // 안내 배너는 "오늘이 운영일이 아니라 옮겼다"일 때만 띄운다. 다른 달을 보고 있으면
    // 그 달의 날짜로 여는 게 당연해서 설명할 것이 없다.
    setPlanDateAutoMoved(yearMonth === todayStr.slice(0, 7) && next !== todayStr);
  }, [holidaysLoaded, loading, yearMonth, todayStr, isOperatingDay]);

  /** 사용자가 날짜를 직접 고름 — 그 날짜가 보고 있는 달 안이면 자동 보정하지 않는다 */
  const changePlanDate = (dateStr: string) => {
    manualPlanDateRef.current = dateStr;
    setPlanDateAutoMoved(false);
    setPlanDate(dateStr);
  };

  /** 안내 배너의 '오늘 보기' */
  const goToPlanToday = () => changePlanDate(todayStr);

  /** 지금 보고 있는 날짜가 운영일이 아님 — 직접 주말·휴일로 이동한 경우까지 포함 */
  const isPlanDateNonOperating = useMemo(
    () => holidaysLoaded && !isOperatingDay(planDate),
    [holidaysLoaded, isOperatingDay, planDate],
  );

  /**
   * 반 관리 모달의 저장 — **그 자리에서 서버까지 커밋한다.**
   *
   * 예전에는 로컬 상태만 바꾸고 상단 '저장'이 서버 쓰기를 맡았다. 그런데 반을
   * 추가하기만 하면 매칭이 하나도 안 바뀌어 isDirty 가 false 로 남았고, 화면은
   * "저장할 것 없음"으로 보이는데 실제로는 미저장이라 이탈 시 조용히 사라졌다.
   *
   * 반 목록과 매칭을 **함께** 커밋하는 이유: 반을 지우면 그 반에 있던 이용자를
   * 미배정으로 돌려야 하는데, 반 목록만 먼저 저장하면 기관 문서에는 없는 반을
   * 가리키는 매칭이 남는다(고아 참조 — `scripts/diagnose-orphan-groups.ts` 의
   * ORPHAN-B). `saveClassMatchingsAndGroups` 가 이미 두 쓰기를 한 트랜잭션으로
   * 묶고 있으므로 그 경계를 그대로 쓴다.
   */
  const handleSaveGroups = async () => {
    if (!userData?.organizationId) return;

    const newGroups = localGroups.map(g => g.trim()).filter(Boolean);
    const history = [...groupHistory];
    const existingIdx = history.findIndex(h => h.yearMonth === yearMonth);
    const newHistory = [...history];
    
    // 최초 저장 시, 기존 반 설정값을 이전 달력의 이력으로 보존
    if (history.length === 0 && organization?.beneficiaryGroups) {
      const [y, m] = yearMonth.split('-');
      let prevY = parseInt(y);
      let prevM = parseInt(m) - 1;
      if (prevM === 0) { prevY -= 1; prevM = 12; }
      const prevYearMonth = `${prevY}-${String(prevM).padStart(2, '0')}`;
      
      newHistory.push({ yearMonth: prevYearMonth, groups: organization.beneficiaryGroups });
    }

    if (existingIdx >= 0) {
      newHistory[existingIdx] = { yearMonth, groups: newGroups };
    } else {
      newHistory.push({ yearMonth, groups: newGroups });
    }

    // 내림차순 정렬
    newHistory.sort((a, b) => b.yearMonth.localeCompare(a.yearMonth));

    // 삭제된 반에 속한 이용자는 미배정으로 돌린다. 반 목록과 같은 트랜잭션으로 커밋해야
    // 기관 문서에 없는 반을 가리키는 매칭이 남지 않는다.
    const removedGroups = groups.filter(g => !newGroups.includes(g));
    const nextMatchings = removedGroups.length > 0
      ? matchings.map(m =>
          removedGroups.includes(m.group) ? { ...m, group: '', staffId: '', staffIds: [] } : m
        )
      : matchings;

    setSaving(true);
    try {
      await persistMatchings(userData.organizationId, nextMatchings, newGroups, newHistory);
      setIsGroupManagerOpen(false);
      // 매칭까지 함께 커밋되므로 문구로 밝힌다 — 무엇이 저장됐는지 숨기지 않는다.
      toast.success('반 목록과 반편성이 저장되었습니다.');
      await fetchData();
    } catch (err) {
      logger.error('Error in handleSaveGroups transaction', err);
      // 저장에 실패했으므로 화면도 되돌리지 않는다 — 모달을 열어 둔 채 재시도할 수 있다.
      toast.error('반 목록 저장에 실패했습니다.');
    } finally {
      setSaving(false);
    }
  };

  /** 매칭 + 반 목록을 한 트랜잭션으로 커밋한다 (반 관리 저장 / 전체 저장 공용). */
  const persistMatchings = async (
    orgId: string,
    current: ClassMatching[],
    nextGroups: string[],
    nextHistory: { yearMonth: string; groups: string[] }[],
  ) => {
    const toSave = current
      // 화면이 미배정 칸을 채우려고 만들어 둔 빈 행은 저장하지 않는다. 저장하면 배정
      // 정보가 하나도 없는 문서가 이용자 수만큼 매달 쌓이고, 다음 달에도 전월 이월로
      // 복제된다. 이미 서버에 있는 문서(temp- 아님)는 그대로 저장한다 — 배정을 해제해
      // 비워진 것일 수 있고, 그 변경은 서버에 반영돼야 한다. 전월 배정을 이월한 temp-
      // 행도 같은 이유로 비었더라도 저장한다 — 빈 문서가 있어야 다음 조회 때 전월 배정이
      // 다시 이월되지 않는다(해제가 사라지는 버그).
      .filter(m => !m.id.startsWith('temp-') || hasClassMatchingContent(m) || carriedTempIds.has(m.id))
      .map(m => m.id.startsWith('temp-') ? { ...m, id: '' } : m);
    // 삭제된 이용자의 고아 매칭도 이번 저장에서 함께 제거한다.
    const toDelete = Array.from(new Set([...deletedMatchingIds, ...orphanMatchingIds]));
    await saveClassMatchingsAndGroups(orgId, toSave, toDelete, nextGroups, nextHistory);
  };

  const handleSaveAll = async () => {
    if (!userData?.organizationId) return;
    setSaving(true);
    try {
      await persistMatchings(userData.organizationId, matchings, groups, groupHistory);
      toast.success('모든 변경사항이 저장되었습니다.');
      await fetchData(); // fetchData 내부에서 savedMatchings도 갱신됨
    } catch (err) {
      logger.error('Error in handleSaveAll transaction', err);
      toast.error('저장에 실패했습니다.');
    } finally {
      setSaving(false);
    }
  };

  const getGroupStaffIds = (group: string): string[] => {
    const m = matchings.find(m2 => m2.group === group);
    if (!m) return [];
    if (m.staffIds && m.staffIds.length > 0) return m.staffIds;
    if (m.staffId) return [m.staffId];
    return [];
  };

  // 이용자를 특정 반에 배정
  const assignToGroup = (beneficiaryId: string, group: string) => {
    const staffIds = getGroupStaffIds(group);
    const staffId = staffIds[0] || '';
    setMatchings(prev => prev.map(m => m.beneficiaryId === beneficiaryId ? { ...m, group, staffIds, staffId } : m));
  };

  // 이용자를 반에서 제거 (미배정으로)
  const removeFromGroup = (beneficiaryId: string) => {
    setMatchings(prev => prev.map(m => m.beneficiaryId === beneficiaryId ? { ...m, group: '', staffId: '', staffIds: [] } : m));
  };

  // 반의 담당 인력(복수) 변경
  const setGroupStaffs = (group: string, newStaffIds: string[]) => {
    const staffId = newStaffIds[0] || '';
    setMatchings(prev => prev.map(m => m.group === group ? { ...m, staffIds: newStaffIds, staffId } : m));
  };

  // 반의 미등록 담당자명(퇴사자 등) 조회/변경 — 등록 직원이 없을 때 출력 담당자명으로 사용
  const getGroupStaffNameOverride = (group: string): string =>
    matchings.find(m => m.group === group)?.staffNameOverride || '';

  const setGroupStaffNameOverride = (group: string, name: string) => {
    setMatchings(prev => prev.map(m => m.group === group ? { ...m, staffNameOverride: name } : m));
  };

  // 검색 키 입력마다 전체가 재렌더되므로 파생값들은 원본이 바뀔 때만 재계산한다.
  const beneficiaryNameMap = useMemo(() => new Map(beneficiaries.map(b => [b.id, b.name])), [beneficiaries]);
  // 이름을 못 찾으면 문서 ID를 그대로 노출하지 않는다(삭제된 이용자 등) — 마지막 방어선.
  const getBeneficiaryName = useCallback(
    (id: string) => beneficiaryNameMap.get(id) || DELETED_BENEFICIARY_LABEL,
    [beneficiaryNameMap]
  );

  const prevMonth = () => { if (selectedMonth === 1) { setSelectedYear(y => y - 1); setSelectedMonth(12); } else setSelectedMonth(m => m - 1); };
  const nextMonth = () => { if (selectedMonth === 12) { setSelectedYear(y => y + 1); setSelectedMonth(1); } else setSelectedMonth(m => m + 1); };
  /** input type="month" 에서 직접 'YYYY-MM' 값을 받아 세팅 */
  const setYearMonth = (ym: string) => {
    const [y, m] = ym.split('-');
    setSelectedYear(parseInt(y, 10));
    setSelectedMonth(parseInt(m, 10));
  };

  const unassigned = useMemo(() => matchings.filter(m => !m.group), [matchings]);
  const filteredUnassigned = useMemo(
    () => unassigned.filter(m => getBeneficiaryName(m.beneficiaryId).includes(unassignedSearch)),
    [unassigned, getBeneficiaryName, unassignedSearch]
  );

  // 현재 상태와 저장된 스냅샷 비교 → 미저장 변경 감지.
  // ⚠️ 화면에서 편집 가능한 것을 **빠짐없이** 포함해야 한다. 하나라도 빠지면 그 항목만
  // 바꾼 사용자는 경고도 배지도 못 본 채 변경을 잃는다.
  const isDirty = useMemo(() => {
    if (deletedMatchingIds.length > 0) return true;
    // 반 목록도 비교한다. 지금은 handleSaveGroups 가 그 자리에서 커밋하므로 실제로
    // 어긋날 일이 없지만, 반 편집이 다시 로컬 전용이 되면 최소한 '미저장' 표시는
    // 뜨게 하는 안전망이다(예전에 이게 없어 조용히 사라졌다). 순서도 본다 — 카드 배치가 달라진다.
    if (groups.length !== savedGroups.length) return true;
    if (groups.some((g, i) => g !== savedGroups[i])) return true;
    if (matchings.length !== savedMatchings.length) return true;
    const toKey = (m: ClassMatching) => JSON.stringify({
      id: m.id.startsWith('temp-') ? '__new__' : m.id,
      beneficiaryId: m.beneficiaryId,
      group: m.group,
      staffId: m.staffId,
      staffIds: [...(m.staffIds ?? [])].sort(),
      staffNameOverride: m.staffNameOverride ?? '',
    });
    const currentKeys = new Set(matchings.map(toKey));
    const savedKeys = new Set(savedMatchings.map(toKey));
    if (currentKeys.size !== savedKeys.size) return true;
    for (const k of currentKeys) if (!savedKeys.has(k)) return true;
    return false;
  }, [deletedMatchingIds, groups, savedGroups, matchings, savedMatchings]);

  // 미저장 변경이 있는 채로 탭을 닫거나 새로고침하면 브라우저 경고를 띄운다.
  // 앱 내부 이동까지 막으려면 데이터 라우터(useBlocker)가 필요한데 이 앱은
  // BrowserRouter 라 불가하다 — 그래서 화면의 '미저장' 배지가 여전히 필요하다.
  useEffect(() => {
    if (!isDirty) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [isDirty]);

  /**
   * 월별 활동정보만 다시 읽는다 (당사자 수정 패널 저장 직후).
   * 이걸 안 하면 반별 일정 입력 패널이 방금 지정한 계획틀을 계속 '미지정'으로 보고,
   * 저장 시 그 이용자를 조용히 건너뛴다.
   */
  const refreshMonthlyActivities = async () => {
    if (!userData?.organizationId) return;
    try {
      setMonthlyActivities(
        await getBeneficiaryMonthlyActivitiesByMonth(userData.organizationId, yearMonth)
      );
    } catch (err) {
      logger.error('월별 활동정보 재조회 실패', err);
    }
  };

  // 새로 배정 가능한 후보 = 재직(active) 직원만. status 미설정 레거시 데이터는 재직으로 간주.
  const assignableStaffs = useMemo(() => staffs.filter(s => (s.status ?? 'active') === 'active'), [staffs]);

  return {
    userData,
    loading,
    saving,
    beneficiaries,
    setBeneficiaries,
    staffs,
    assignableStaffs,
    groups,
    matchings,
    selectedYear,
    selectedMonth,
    yearMonth,
    isGroupManagerOpen,
    setIsGroupManagerOpen,
    localGroups,
    setLocalGroups,
    unassignedSearch,
    setUnassignedSearch,
    editingBeneficiary,
    setEditingBeneficiary,
    templates,
    monthlyActivities,
    selectedGroupForPlan,
    setSelectedGroupForPlan,
    planDate,
    changePlanDate,
    planDateAutoMoved,
    isPlanDateNonOperating,
    goToPlanToday,
    todayStr,
    handleSaveGroups,
    handleSaveAll,
    refreshMonthlyActivities,
    getGroupStaffIds,
    assignToGroup,
    removeFromGroup,
    setGroupStaffs,
    getGroupStaffNameOverride,
    setGroupStaffNameOverride,
    getBeneficiaryName,
    prevMonth,
    nextMonth,
    setYearMonth,
    unassigned,
    filteredUnassigned,
    isDirty,
  };
}
