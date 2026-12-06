import { useState, useMemo, useRef, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useDebouncedMonthEffect } from './useDebouncedMonthEffect';
import { format } from 'date-fns';
import { useAuth } from './useAuth';
import { fetchMonthlyOrgData, peekMonthlyOrgData } from '../lib/firestore/monthlyOrgData';
import type { MonthlyOrgData, MonthlyOrgDataOptions } from '../lib/firestore/monthlyOrgData';
import { useMonthlyActivityRecords } from './firestore/useActivityRecords';
import { useBeneficiaries } from './firestore/useBeneficiaries';
import { useActivityCalendarView } from './activityRecord/useActivityCalendarView';
import { useActivityRecordPopovers } from './activityRecord/useActivityRecordPopovers';
import { useCommonProgramInsert } from './activityRecord/useCommonProgramInsert';
import { confirmActivityRecord, unconfirmActivityRecord } from '../lib/firestore/activityRecords';
import {
  countPendingReview,
  groupByDate,
  nextFilterTypes,
  resolveDynamicSlots,
  selectActiveClients,
  sortPlansByTime,
  uniqueProgramNames,
} from '../lib/activityRecordManagerSelectors';
import type { Program } from '../types/program';
import toast from '../lib/toast';
import type { ActivityPlan } from '../types/activityPlan';
import type { ClassMatching } from '../types/classMatching';
import type { User as AppUser } from '../types/user';

import type { BeneficiaryMonthlyActivity } from '../types/beneficiaryMonthlyActivity';
import type { ScheduleSetting } from '../types/scheduleSetting';
import { resolveExclusionSettings } from '../lib/utils/workingDayUtils';
import { isTerminatedBeforeMonth } from '../lib/beneficiaryPeriod';
import { logger } from '../lib/logger';

// 공통 프로그램 모달이 이 훅에서 타입을 가져간다 — 정의는 분리된 모듈로 옮겼다.
export type { CommonProgramInsertPreview } from '../lib/activityRecordManagerSelectors';
export type { CommonProgramChangeParams } from './activityRecord/useCommonProgramInsert';

// records 는 별도 실시간 구독(useMonthlyActivityRecords)이 담당하므로 여기서 제외한다.
const FETCH_OPTIONS: MonthlyOrgDataOptions = {
  plans: true,

  templates: true,
  monthlyActivities: true,
  classMatchings: true,
  organization: true,
  members: true,
  customHolidays: true,
  scheduleSettings: true,
  // 공통 프로그램 변경 시 분류표 미등록 여부 판별에 사용 (getPrograms 캐시 공유)
  programs: true,
};

export function useActivityRecordManager() {
  const { userData } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const focusUserId = searchParams.get('focusUserId');
  const focusMonth = searchParams.get('month');
  const openModalDate = searchParams.get('openDate');
  
  const [plans, setPlans] = useState<ActivityPlan[]>([]);
  const [classMatchings, setClassMatchings] = useState<ClassMatching[]>([]);
  const [employees, setEmployees] = useState<AppUser[]>([]);
  const [holidays, setHolidays] = useState<Record<string, string>>({});
  // 기관 문서의 레거시 주말·공휴일 필드 + 기본 계획틀. 주말/공휴일 제외 여부는 설정 이력
  // (scheduleSettings)이 우선이고, 이력이 없는 달에 한해 이 값이 폴백으로 쓰인다.
  const [orgDocSettings, setOrgDocSettings] = useState<{ excludeWeekends?: boolean; excludeHolidays?: boolean; dailyPlanTemplate?: { id: string; name: string; startTime: string; endTime: string; }[] }>({});
  const [scheduleSettings, setScheduleSettings] = useState<ScheduleSetting[]>([]);

  const [dailyPlanTemplatesData, setDailyPlanTemplatesData] = useState<import('../types/dailyPlanTemplate').DailyPlanTemplate[]>([]);
  const [monthlyActivities, setMonthlyActivities] = useState<BeneficiaryMonthlyActivity[]>([]);
  const [programObjects, setProgramObjects] = useState<Program[]>([]);
  const [loading, setLoading] = useState(false);

  // 달력 뷰(현재 월·뷰 타입·표시 날짜·이동) — 표시 중인 달의 주말 제외 설정에 의존
  const excludeWeekendsFor = useCallback(
    (month: Date) => resolveExclusionSettings(scheduleSettings, format(month, 'yyyy-MM'), orgDocSettings).excludeWeekends,
    [scheduleSettings, orgDocSettings],
  );
  const {
    currentMonth, setCurrentMonth, viewType, setViewType, displayDays, WEEKDAYS,
    gridColsClass, colsCount, commonProgramDateBounds, handlePrevMonth, handleNextMonth,
  } = useActivityCalendarView(focusMonth, excludeWeekendsFor);

  const yearMonth = format(currentMonth, 'yyyy-MM');

  /** 표시 중인 달에 적용되는 기관 설정 (주말·공휴일 제외 + 기본 계획틀) */
  const orgSettings = useMemo(() => ({
    ...resolveExclusionSettings(scheduleSettings, yearMonth, orgDocSettings),
    dailyPlanTemplate: orgDocSettings.dailyPlanTemplate,
  }), [scheduleSettings, yearMonth, orgDocSettings]);
  const { records, setRecords } = useMonthlyActivityRecords(userData?.organizationId || undefined, yearMonth);
  const { beneficiaries: rawBeneficiaries } = useBeneficiaries(userData?.organizationId || undefined);
  // 렌더마다 새 배열이 되면 activeClients useMemo와 memo된 달력 셀들이 전부 무효화된다.
  // 종결월이 지난 당사자는 그 이후 달의 기록 대상이 아니다(종결월까지는 유지).
  const beneficiaries = useMemo(
    () => rawBeneficiaries.filter(b => b.isActive && !isTerminatedBeforeMonth(b, yearMonth)),
    [rawBeneficiaries, yearMonth],
  );

  const [filterTypes, setFilterTypes] = useState<string[]>(['all']);

  // pending_review 기록 총 건수 (탭 뱃지용). 결석은 확인 대상이 아니므로 제외한다.
  const pendingReviewCount = countPendingReview(records);

  const toggleFilter = (id: string) => setFilterTypes(nextFilterTypes(filterTypes, id));

  // 모달·팝오버 UI 상태 (기록 입력 모달, 이용자/직원 팝오버, 달력 ref)
  const {
    isModalOpen, setIsModalOpen, selectedDate, setSelectedDate, selectedClient, setSelectedClient,
    popoverDate, setPopoverDate, popoverAnchor, setPopoverAnchor, searchTerm, setSearchTerm,
    popoverRef, staffPopover, setStaffPopover, calendarContainerRef,
    openModal, handleStaffRecordClick, handleCellClick,
  } = useActivityRecordPopovers({ openModalDate, focusUserId, searchParams, setSearchParams });

  // 월 빠른 전환 등으로 페칭이 겹칠 때 늦게 도착한 이전 응답이 상태를 덮지 않도록 한다.
  const fetchSeqRef = useRef(0);

  /**
   * @param opts.skipSnapshot mutation 직후 재조회 시 true.
   *   스냅샷은 mutation 이전 데이터라, 그리면 변경이 잠깐 되돌아간 것처럼 깜빡인다.
   */
  const fetchData = async (opts?: { skipSnapshot?: boolean }) => {
    if (!userData?.organizationId) return;
    const seq = ++fetchSeqRef.current;
    const yearMonth = format(currentMonth, 'yyyy-MM');

    const applyData = (data: MonthlyOrgData) => {
      setDailyPlanTemplatesData(data.templates ?? []);
      setMonthlyActivities(data.monthlyActivities ?? []);
      setClassMatchings(data.classMatchings ?? []);
      setProgramObjects(data.programs ?? []);

      const orgData = data.organization;
      setOrgDocSettings({
        excludeWeekends: orgData?.excludeWeekends,
        excludeHolidays: orgData?.excludeHolidays,
        dailyPlanTemplate: orgData?.dailyPlanTemplate,
      });
      if (data.scheduleSettings) setScheduleSettings(data.scheduleSettings);

      setEmployees((data.members ?? []).filter(e => !e.disabledAt));
      setHolidays(data.holidays ?? {});

      setPlans(sortPlansByTime(data.plans ?? []));
    };

    // stale-while-revalidate: 마지막 페칭 스냅샷이 있으면 스피너 없이 즉시 그리고,
    // 아래 서버 페칭으로 최신 데이터를 다시 반영한다.
    const cached = opts?.skipSnapshot
      ? null
      : peekMonthlyOrgData(userData.organizationId, yearMonth, FETCH_OPTIONS);
    if (cached) applyData(cached);
    else setLoading(true);

    try {
      const data = await fetchMonthlyOrgData(userData.organizationId, yearMonth, FETCH_OPTIONS);
      if (seq !== fetchSeqRef.current) return;
      applyData(data);
    } catch (error) {
      if (seq !== fetchSeqRef.current) return;
      logger.error('Error fetching data:', error);
        toast.error('데이터를 불러오지 못했습니다.');
    } finally {
      if (seq === fetchSeqRef.current) setLoading(false);
    }
  };

  // 월 빠른 연속 이동 시 중간 월 페칭을 막는다 — 첫 진입은 즉시, 이후 변경은 디바운스.
  useDebouncedMonthEffect(() => fetchData(), [currentMonth, userData?.organizationId], !!userData?.organizationId);


  // 공통 프로그램(일정 삽입) 흐름 — 모달 상태·미리보기·제출·미등록 프로그램 분류 지정
  const commonProgram = useCommonProgramInsert({
    userData, records, setRecords, plans, monthlyActivities, dailyPlanTemplatesData,
    fallbackTemplate: orgSettings.dailyPlanTemplate ?? [],
    classMatchings, beneficiaries, programObjects, setProgramObjects,
  });

  /** 기존 기록에서 프로그램명 고유 목록 추출 (자동완성용) */
  const programNames = useMemo(() => uniqueProgramNames(records), [records]);

  const plansByDate = useMemo(() => groupByDate(plans), [plans]);

  const recordsByDate = useMemo(() => groupByDate(records), [records]);

  const activeClients = useMemo(
    () => selectActiveClients(beneficiaries, classMatchings, focusUserId),
    [classMatchings, beneficiaries, focusUserId],
  );

  const getUserGroup = useMemo(() => {
    const groupMap = new Map(classMatchings.map(m => [m.beneficiaryId, m.group]));
    return (clientId: string) => groupMap.get(clientId);
  }, [classMatchings]);

  const dynamicSlots = useMemo(() => resolveDynamicSlots(orgSettings.dailyPlanTemplate), [orgSettings.dailyPlanTemplate]);

  const handlePopoverToggleConfirm = async (recordId: string, currentStatus: string) => {
    // 결석은 확인 대상이 아니다. 어떤 경로로도 status='absent'가 덮어써지지 않게 방어한다.
    if (currentStatus === 'absent' || records.find(r => r.id === recordId)?.status === 'absent') return;
    try {
      if (currentStatus === 'completed') {
        await unconfirmActivityRecord(recordId);
        setRecords(prev => prev.map(r => r.id === recordId ? { ...r, status: 'pending_review' } : r));
        toast.success('확인이 취소되었습니다.');
      } else {
        await confirmActivityRecord(recordId);
        setRecords(prev => prev.map(r => r.id === recordId ? { ...r, status: 'completed' } : r));
        toast.success('확인 처리되었습니다.');
      }
    } catch (err) {
      logger.error(err);
        toast.error('상태 변경에 실패했습니다.');
    }
  };

  return {
    userData,
    searchParams,
    setSearchParams,
    focusUserId,
    currentMonth,
    setCurrentMonth,
    plans,
    classMatchings,
    employees,
    holidays,
    orgSettings,
    scheduleSettings,

    loading,
    records,
    setRecords,
    beneficiaries,
    filterTypes,
    toggleFilter,
    pendingReviewCount,
    viewType,
    setViewType,
    isModalOpen,
    setIsModalOpen,
    selectedDate,
    setSelectedDate,
    selectedClient,
    setSelectedClient,
    popoverDate,
    setPopoverDate,
    popoverAnchor,
    setPopoverAnchor,
    searchTerm,
    setSearchTerm,
    popoverRef,
    staffPopover,
    setStaffPopover,
    calendarContainerRef,
    displayDays,
    WEEKDAYS,
    gridColsClass,
    colsCount,
    plansByDate,
    recordsByDate,
    activeClients,
    dynamicSlots,
    getUserGroup,
    openModal,
    handleStaffRecordClick,
    handlePopoverToggleConfirm,
    handleCellClick,
    handlePrevMonth,
    handleNextMonth,
    dailyPlanTemplatesData,
    monthlyActivities,
    isCommonProgramModalOpen: commonProgram.isCommonProgramModalOpen,
    setIsCommonProgramModalOpen: commonProgram.setIsCommonProgramModalOpen,
    handleCommonProgramSubmit: commonProgram.handleCommonProgramSubmit,
    commonProgramGroups: commonProgram.commonProgramGroups,
    getCommonProgramInsertPreview: commonProgram.getCommonProgramInsertPreview,
    commonProgramDateBounds,
    programNames,
    // 새로운 프로그램 분류 지정 모달 (공통 프로그램 변경 경로)
    newProgramModalOpen: commonProgram.newProgramModalOpen,
    setNewProgramModalOpen: commonProgram.setNewProgramModalOpen,
    pendingNewPrograms: commonProgram.pendingNewPrograms,
    setPendingNewPrograms: commonProgram.setPendingNewPrograms,
    submitCallback: commonProgram.submitCallback,
    setSubmitCallback: commonProgram.setSubmitCallback,
    handleNewProgramSuccess: commonProgram.handleNewProgramSuccess,
    // 외부(일괄 업로드 onSuccess 등)에서는 mutation 직후에 호출하므로 스냅샷을 건너뛴다.
    fetchData: () => fetchData({ skipSnapshot: true })
  };
}
