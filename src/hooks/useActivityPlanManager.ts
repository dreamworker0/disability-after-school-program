import { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { format, parseISO } from 'date-fns';
import { useAuth } from './useAuth';
import { addActivityPlan, updateActivityPlan, deleteActivityPlan, upsertCommonSlotActivityPlansBatch, getActivityPlansByDate } from '../lib/firestore/activityPlans';
import { getDailyPlanTemplates } from '../lib/firestore/dailyPlanTemplates';
import { fetchMonthlyOrgData, peekMonthlyOrgData, invalidateMonthlyOrgDataSnapshot } from '../lib/firestore/monthlyOrgData';
import type { MonthlyOrgData, MonthlyOrgDataOptions } from '../lib/firestore/monthlyOrgData';
import { useActivityCalendarView } from './activityRecord/useActivityCalendarView';
import { getGroupsForYearMonth } from '../lib/groupHistory';
import { useConfirmStore } from '../store/useConfirmStore';
import toast from '../lib/toast';

import type { ActivityPlan, ActivityPlanFormData } from '../types/activityPlan';
import type { Beneficiary } from '../types/beneficiary';
import type { User as AppUser } from '../types/user';
import type { Program } from '../types/program';
import type { DailyPlanTemplate } from '../types/dailyPlanTemplate';
import type { ClassMatching } from '../types/classMatching';
import type { BeneficiaryMonthlyActivity } from '../types/beneficiaryMonthlyActivity';
import type { DailyPlanTemplateItem } from '../components/admin/DailyPlanTemplate/types';
import type { ScheduleSetting } from '../types/scheduleSetting';
import { resolveExclusionSettings } from '../lib/utils/workingDayUtils';
import { isTerminatedBeforeMonth } from '../lib/beneficiaryPeriod';
import { useDebouncedMonthEffect } from './useDebouncedMonthEffect';
import { useNewProgramGate } from './activityPlan/useNewProgramGate';
import { useActivityPlanGroupModal } from './activityPlan/useActivityPlanGroupModal';
import { logger } from '../lib/logger';
import { localCache } from '../lib/localCache';
import { buildProgramCategoryMap, enrichPlanCategory } from '../lib/activityPlanProgramCategory';
import { nextFilterTypes } from '../lib/activityRecordManagerSelectors';
import {
  commonInputProbePlan,
  filterMatchingsByTemplate,
  findStaffName,
  mergeRefetchedDates,
  planToFormData,
  plansForDay,
  stripFieldsForPlanType,
  uniqueDates,
  uniqueMatchingGroups,
} from '../lib/activityPlanManagerSelectors';

/** 월 무관 — 최초 1회 + mutation 후 재조회 시에만 */
const STATIC_OPTIONS: MonthlyOrgDataOptions = {
  beneficiaries: true,
  organization: true,
  templates: true,
  members: true,
  programs: true,
  scheduleSettings: true,
};

/** 월 종속 — 월이 바뀌면 다시 가져옴 */
const MONTHLY_OPTIONS: MonthlyOrgDataOptions = {
  plans: true,
  classMatchings: true,
  monthlyActivities: true,
  customHolidays: true,
};



export function useActivityPlanManager() {
  const { userData } = useAuth();
  const confirm = useConfirmStore(state => state.confirm);

  const [plans, setPlans] = useState<ActivityPlan[]>([]);
  const [beneficiaries, setBeneficiaries] = useState<Beneficiary[]>([]);
  const [allGroups, setAllGroups] = useState<string[]>([]);
  const [employees, setEmployees] = useState<AppUser[]>([]);
  const [allProgramObjects, setAllProgramObjects] = useState<Program[]>([]);
  // programs/programObjects 는 allProgramObjects 에서 파생 — 별도 상태 동기화 불필요 (Gemini 리뷰)
  const programObjects = useMemo(() => allProgramObjects.filter(p => p.isActive), [allProgramObjects]);
  const programs = useMemo(() => Array.from(new Set(programObjects.map(p => p.subCategory))), [programObjects]);
  const [dailyPlanTemplatesData, setDailyPlanTemplatesData] = useState<DailyPlanTemplate[]>([]);
  const [classMatchings, setClassMatchings] = useState<ClassMatching[]>([]);
  const [beneficiaryActivities, setBeneficiaryActivities] = useState<BeneficiaryMonthlyActivity[]>([]);
  const [loading, setLoading] = useState(false);
  const [holidays, setHolidays] = useState<Record<string, string>>({});
  // 기관 문서의 레거시 주말·공휴일 필드 + 기본 계획틀. 주말/공휴일 제외 여부는 설정 이력
  // (scheduleSettings)이 우선이고, 이력이 없는 달에 한해 이 값이 폴백으로 쓰인다.
  const [orgDocSettings, setOrgDocSettings] = useState<{
    excludeWeekends?: boolean;
    excludeHolidays?: boolean;
    dailyPlanTemplate?: DailyPlanTemplateItem[];
  }>({});
  const [scheduleSettings, setScheduleSettings] = useState<ScheduleSetting[]>([]);

  const [filterTypes, setFilterTypes] = useState<string[]>(['all']);

  // 달력 뷰(현재 월·뷰 타입·표시 날짜·이동) — 공용 훅 재사용 (이 화면은 focusMonth 없음 → null)
  const excludeWeekendsFor = useCallback(
    (month: Date) => resolveExclusionSettings(scheduleSettings, format(month, 'yyyy-MM'), orgDocSettings).excludeWeekends,
    [scheduleSettings, orgDocSettings],
  );
  const {
    currentMonth, setCurrentMonth, viewType, setViewType, displayDays,
  } = useActivityCalendarView(null, excludeWeekendsFor);

  /** 표시 중인 달에 적용되는 기관 설정 (주말·공휴일 제외 + 기본 계획틀) */
  const orgSettings = useMemo(() => ({
    ...resolveExclusionSettings(scheduleSettings, format(currentMonth, 'yyyy-MM'), orgDocSettings),
    dailyPlanTemplate: orgDocSettings.dailyPlanTemplate,
  }), [scheduleSettings, currentMonth, orgDocSettings]);

  // beneficiaries는 월 무관으로 1회 로드되므로, 표시 중인 달 기준으로 종결자를 걸러 낸다.
  const monthBeneficiaries = useMemo(
    () => beneficiaries.filter(b => !isTerminatedBeforeMonth(b, format(currentMonth, 'yyyy-MM'))),
    [beneficiaries, currentMonth],
  );

  const dailyPlanTemplate = orgSettings.dailyPlanTemplate || [];
  const REQUIRED_SLOTS = dailyPlanTemplate.map(t => t.name);

  // 프로그램명 → {대분류, 중분류} 맵 (저장 시 계획에 분류를 denormalize 하는 데 사용).
  // 비활성 프로그램도 포함한 전체 목록으로 만든다 — 그러지 않으면 비활성 프로그램을 쓰는
  // 계획을 재저장할 때 분류표에 값이 있는데도 대분류/중분류가 유실된다.
  const programCategoryMap = useMemo(() => buildProgramCategoryMap(allProgramObjects), [allProgramObjects]);
  // '신규 프로그램' 판별용 이름 집합도 전체 목록 기준. 비활성 프로그램은 이미 등록된
  // 것이므로 신규로 잡아 중복 등록(addProgram)하지 않도록 한다. (드롭다운 옵션인
  // programs/programObjects 는 활성만 노출)
  const knownProgramNames = useMemo(
    () => new Set(allProgramObjects.map(p => p.subCategory).filter(Boolean)),
    [allProgramObjects]
  );

  // Modal states
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [selectedDate, setSelectedDate] = useState<Date>(new Date());
  const [editingId, setEditingId] = useState<string | null>(null);
  const [planType, setPlanType] = useState<'1:1' | 'group'>('1:1');
  const [formData, setFormData] = useState<Partial<ActivityPlanFormData>>({
    date: format(new Date(), 'yyyy-MM-dd'),
    activityType: '신체활동지원',
    startTime: '09:00',
    endTime: '12:00',
    beneficiaryId: '',
    staffUid: '',
    group: '',
    program: '',
    timeSlot: '오전',
  });

  // Bulk states
  const [isBulkModalOpen, setIsBulkModalOpen] = useState(false);
  const [isDirectInputModalOpen, setIsDirectInputModalOpen] = useState(false);
  const [isCommonModalOpen, setIsCommonModalOpen] = useState(false);

  // 분류표에 없는 프로그램이면 저장 전에 '새로운 프로그램 분류 지정' 모달을 거친다
  const newProgramGate = useNewProgramGate({ orgId: userData?.organizationId, knownProgramNames, plans });
  const { checkAndSubmit } = newProgramGate;

  const toggleFilter = (id: string) => setFilterTypes(nextFilterTypes(filterTypes, id));

  // 월 빠른 전환 등으로 페칭이 겹칠 때 늦게 도착한 이전 응답이 상태를 덮지 않도록 한다.
  const fetchSeqRef = useRef(0);
  // static 데이터 최초 로드 완료 여부 — 월 데이터는 static 로드 후에만 의미가 있으므로 순서 보호용.
  const staticLoadedRef = useRef(false);

  /** 월 무관 데이터 (beneficiaries, organization, templates, members, programs) 최초 1회 로드 */
  const fetchStaticData = async () => {
    if (!userData?.organizationId) return;
    try {
      const yearMonth = format(currentMonth, 'yyyy-MM');
      const data = await fetchMonthlyOrgData(userData.organizationId, yearMonth, STATIC_OPTIONS);
      setBeneficiaries((data.beneficiaries ?? []).filter(b => b.isActive));
      const orgData = data.organization;
      const currentGroups = getGroupsForYearMonth(orgData, yearMonth);
      setAllGroups(currentGroups);
      setOrgDocSettings({
        excludeWeekends: orgData?.excludeWeekends,
        excludeHolidays: orgData?.excludeHolidays,
        dailyPlanTemplate: orgData?.dailyPlanTemplate,
      });
      if (data.scheduleSettings) setScheduleSettings(data.scheduleSettings);
      setDailyPlanTemplatesData(data.templates ?? []);
      setEmployees((data.members ?? []).filter(e => !e.disabledAt));
      setAllProgramObjects(data.programs ?? []);
      staticLoadedRef.current = true;
    } catch (error) {
      logger.error('Error fetching static data:', error);
      toast.error('기본 데이터를 불러오지 못했습니다.');
    }
  };

  /**
   * 월 종속 데이터 (plans, classMatchings, monthlyActivities, holidays) 로드.
   * @param opts.skipSnapshot mutation 직후 재조회 시 true.
   */
  const fetchMonthlyData = async (opts?: { skipSnapshot?: boolean }) => {
    if (!userData?.organizationId) return;
    const seq = ++fetchSeqRef.current;
    const yearMonth = format(currentMonth, 'yyyy-MM');

    const applyMonthlyData = (data: MonthlyOrgData) => {
      setPlans(data.plans ?? []);
      setClassMatchings(data.classMatchings ?? []);
      setBeneficiaryActivities(data.monthlyActivities ?? []);
      setHolidays(data.holidays ?? {});
      // classMatchings가 새 월에 맞게 바뀌었으므로 allGroups도 재계산
      // organization 조회 없이 classMatchings만으로 그룹 목록 도출
      const uniqueGroups = uniqueMatchingGroups(data.classMatchings ?? []);
      if (uniqueGroups.length > 0) setAllGroups(uniqueGroups);
    };

    // stale-while-revalidate: 마지막 페칭 스냅샷이 있으면 스피너 없이 즉시 그림.
    const cached = opts?.skipSnapshot
      ? null
      : peekMonthlyOrgData(userData.organizationId, yearMonth, MONTHLY_OPTIONS);
    if (cached) applyMonthlyData(cached);
    else setLoading(true);

    // 콜드 로딩(메모리 스냅샷 없음): Firestore 로컬(IndexedDB) 캐시로 첫 화면을 먼저 그린다.
    let serverApplied = false;
    if (!cached && !opts?.skipSnapshot) {
      fetchMonthlyOrgData(userData.organizationId, yearMonth, MONTHLY_OPTIONS, { source: 'cache' })
        .then(cacheData => {
          if (serverApplied || seq !== fetchSeqRef.current) return;
          if ((cacheData.plans?.length ?? 0) === 0) return;
          applyMonthlyData(cacheData);
          setLoading(false);
        })
        .catch(() => { /* 캐시 선표시 실패는 무시 — 서버 페칭이 곧 그린다 */ });
    }

    try {
      const data = await fetchMonthlyOrgData(userData.organizationId, yearMonth, MONTHLY_OPTIONS);
      if (seq !== fetchSeqRef.current) return;
      serverApplied = true;
      applyMonthlyData(data);
    } catch (error) {
      if (seq !== fetchSeqRef.current) return;
      logger.error('Error fetching monthly data:', error);
      toast.error('월별 데이터를 불러오지 못했습니다.');
    } finally {
      if (seq === fetchSeqRef.current) setLoading(false);
    }
  };

  /** mutation 직후 전체 월 데이터 재조회 (skipSnapshot: true) */
  const fetchData = () => fetchMonthlyData({ skipSnapshot: true });

  // ── 최초 마운트 시 static 데이터 로드 → 완료 후 monthly 데이터 로드 ──
  useEffect(() => {
    if (!userData?.organizationId) return;
    staticLoadedRef.current = false;
    fetchStaticData().then(() => {
      fetchMonthlyData();
    });
    // orgId 변경 시에만 재실행 (currentMonth 변경은 아래 useDebouncedMonthEffect가 담당)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userData?.organizationId]);

  // 월 빠른 연속 이동 시 중간 월 페칭을 막는다 — 첫 진입은 위 useEffect에서 처리, 이후 변경만 디바운스.
  useDebouncedMonthEffect(
    () => { if (staticLoadedRef.current) fetchMonthlyData(); },
    [currentMonth, userData?.organizationId],
    !!userData?.organizationId,
  );

  /**
   * mutation 직후 영향받은 날짜의 계획만 부분 재조회한다.
   * 한 달 계획이 수천 건이라 매 저장마다 월 전체를 재다운로드하면 수 초씩 걸리던 것을,
   * 해당 날짜(수십 건)만 다시 받아 상태에 병합하는 방식으로 줄인다.
   * 실패 시에는 기존 전체 재조회로 폴백한다.
   */
  const refetchDates = async (dates: (string | undefined)[]) => {
    const orgId = userData?.organizationId;
    if (!orgId) return;
    const uniq = uniqueDates(dates);
    if (uniq.length === 0) {
      fetchData();
      return;
    }
    try {
      const lists = await Promise.all(uniq.map(d => getActivityPlansByDate(orgId, d)));
      const fresh = lists.flat();
      setPlans(prev => mergeRefetchedDates(prev, uniq, fresh));
      // 메모리 스냅샷은 mutation 이전 데이터로 남으므로 해당 월을 무효화한다
      new Set(uniq.map(d => d.slice(0, 7))).forEach(ym => invalidateMonthlyOrgDataSnapshot(orgId, ym));
    } catch (err) {
      logger.error('날짜 부분 재조회 실패 — 전체 재조회로 폴백:', err);
      fetchData();
    }
  };

  // 계획틀 설정(DailyPlanTemplateManager)에서 템플릿을 수정/추가/삭제하면 localCache가
  // 무효화된다. 같은 탭에 마운트된 이 화면은 fetchData 의존성이 바뀌지 않아 갱신되지 않으므로,
  // 무효화 신호를 구독해 템플릿만 즉시 refetch 한다(새로고침 없이 정합성 확보).
  useEffect(() => {
    const orgId = userData?.organizationId;
    if (!orgId) return;
    const unsub = localCache.subscribe(`dailyPlanTemplates_${orgId}`, () => {
      getDailyPlanTemplates(orgId)
        .then(setDailyPlanTemplatesData)
        .catch(err => logger.error('계획틀 캐시 무효화 후 refetch 실패:', err));
    });
    return unsub;
  }, [userData?.organizationId]);

  const getPlansForDay = (date: Date) => plansForDay(plans, date);

  const getStaffName = (uid?: string) => findStaffName(employees, uid);

  // 반(group) 계획 모달 — 열기(초기값 시드)·저장(구성원별 펼침 → 교체 저장)·초기화
  const groupModal = useActivityPlanGroupModal({
    userData, plans, classMatchings, beneficiaryActivities, dailyPlanTemplatesData, programCategoryMap,
    checkAndSubmit, refetchDates, confirm,
    closeSinglePlanModal: () => setIsModalOpen(false),
  });

  const handleCommonInputSubmit = async (date: Date, templateId: string, timeSlots: string[], program: string) => {
    if (!userData?.organizationId || !userData?.id) return;
    const dateStr = format(date, 'yyyy-MM-dd');
    
    // 선택된 템플릿에 해당하는 당사자만 필터링
    const targetMatchings = filterMatchingsByTemplate(classMatchings, beneficiaryActivities, templateId);

    if (targetMatchings.length === 0) {
      toast.error('선택한 하루 계획틀이 적용된 당사자가 없습니다.');
      setIsCommonModalOpen(false);
      return;
    }

    const commonCategory = programCategoryMap.get(program);
    const exec = async () => {
      try {
        await upsertCommonSlotActivityPlansBatch(
          userData.organizationId!,
          dateStr,
          timeSlots,
          program,
          userData.id!,
          targetMatchings.map(m => ({ group: m.group, beneficiaryId: m.beneficiaryId })),
          commonCategory ? { programMainCategory: commonCategory.main, programMidCategory: commonCategory.mid || null } : undefined
        );
        toast.success(`${dateStr}의 ${timeSlots.length}개 슬롯에 일정이 공통 적용되었습니다.`);
        setIsCommonModalOpen(false);
        refetchDates([dateStr]);
      } catch (err) {
        logger.error(err);
        toast.error('공통 일정 적용에 실패했습니다.');
      }
    };

    // program 이름 검증을 위해 임시 객체를 만들어 전달 (공통 일정은 1개 프로그램만 사용)
    const tempPlan = commonInputProbePlan(dateStr, program);
    checkAndSubmit([tempPlan], exec);
  };

  const handleEditPlan = (e: React.MouseEvent, plan: ActivityPlan) => {
    e.stopPropagation();
    setSelectedDate(parseISO(plan.date));
    setEditingId(plan.id);
    setPlanType(plan.group ? 'group' : '1:1');
    setFormData(planToFormData(plan));
    groupModal.setIsGroupModalOpen(false);
    setIsModalOpen(true);
  };

  const handleDeletePlan = async (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    const ok = await confirm({
      title: '일정 삭제',
      message: '이 일정을 삭제하시겠습니까?',
      confirmText: '삭제',
      confirmColor: 'danger',
    });
    if (ok) {
      try {
        const deletedDate = plans.find(p => p.id === id)?.date;
        await deleteActivityPlan(id);
        toast.success('일정이 삭제되었습니다.');
        refetchDates([deletedDate]);
      } catch (err) {
        logger.error(err);
        toast.error('삭제에 실패했습니다.');
      }
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userData?.organizationId || !userData?.id) return;
    if (!formData.beneficiaryId) {
      toast.error('당사자를 선택해주세요.');
      return;
    }
    if (!formData.staffUid) {
      toast.error('담당 직원을 선택해주세요.');
      return;
    }

    try {
      const rawPlanData = stripFieldsForPlanType(formData, planType);
      // 저장 직전 프로그램 대분류/중분류 denormalize (group 계획에서만 program 존재)
      const planData = enrichPlanCategory(rawPlanData, programCategoryMap);

      const exec = async () => {
        // 날짜를 바꿔 수정하면 원래 날짜와 새 날짜 모두 갱신해야 한다
        const originalDate = editingId ? plans.find(p => p.id === editingId)?.date : undefined;
        if (editingId) {
          await updateActivityPlan(editingId, planData);
          toast.success('일정이 수정되었습니다.');
        } else {
          await addActivityPlan(userData.organizationId!, userData.id!, planData);
          toast.success('일정이 등록되었습니다.');
        }
        setIsModalOpen(false);
        refetchDates([planData.date, originalDate]);
      };

      if (planType === 'group' && planData.program) {
        checkAndSubmit([planData], exec);
      } else {
        await exec();
      }
    } catch (err) {
      logger.error(err);
        toast.error('일정 저장에 실패했습니다.');
    }
  };

  return {
    userData,
    currentMonth, setCurrentMonth,
    plans, beneficiaries: monthBeneficiaries, allGroups, employees, programs, programObjects,
    dailyPlanTemplatesData, classMatchings, beneficiaryActivities, loading, holidays, orgSettings,
    filterTypes, toggleFilter, viewType, setViewType,
    isModalOpen, setIsModalOpen, selectedDate, setSelectedDate,
    editingId, setEditingId, planType, setPlanType, formData, setFormData,
    isGroupModalOpen: groupModal.isGroupModalOpen, setIsGroupModalOpen: groupModal.setIsGroupModalOpen,
    isGroupEditing: groupModal.isGroupEditing, setIsGroupEditing: groupModal.setIsGroupEditing,
    selectedGroupModal: groupModal.selectedGroupModal, setSelectedGroupModal: groupModal.setSelectedGroupModal,
    groupFormData: groupModal.groupFormData, setGroupFormData: groupModal.setGroupFormData,
    groupCustomSlots: groupModal.groupCustomSlots, setGroupCustomSlots: groupModal.setGroupCustomSlots,
    isBulkModalOpen, setIsBulkModalOpen, isDirectInputModalOpen, setIsDirectInputModalOpen,
    isCommonModalOpen, setIsCommonModalOpen,
    newProgramModalOpen: newProgramGate.newProgramModalOpen, setNewProgramModalOpen: newProgramGate.setNewProgramModalOpen,
    pendingNewPrograms: newProgramGate.pendingNewPrograms, setPendingNewPrograms: newProgramGate.setPendingNewPrograms,
    submitCallback: newProgramGate.submitCallback, setSubmitCallback: newProgramGate.setSubmitCallback,
    // 외부(일괄 업로드 onSuccess 등)에서는 mutation 직후에 호출하므로 스냅샷을 건너뛴다.
    fetchData,
    displayDays, getPlansForDay, getStaffName,
    handleGroupClick: groupModal.handleGroupClick, handleGroupSubmit: groupModal.handleGroupSubmit, handleGroupClear: groupModal.handleGroupClear,
    handleCommonInputSubmit, handleEditPlan, handleDeletePlan, handleSubmit,
    REQUIRED_SLOTS
  };
}
