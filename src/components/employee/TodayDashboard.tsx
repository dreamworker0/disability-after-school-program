import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useTodayDashboard } from '../../hooks/useTodayDashboard';
import { useAuth } from '../../hooks/useAuth';
import { useEmployeeMenuPermissions } from '../../hooks/useEmployeeMenuPermissions';
import { format, addDays, isSameDay, isBefore, startOfDay, isWeekend } from 'date-fns';
import { ko } from 'date-fns/locale';
import toast from '../../lib/toast';
import type { ClassMatching } from '../../types/classMatching';
import type { ActivityRecord } from '../../types/activityRecord';
import { addActivityRecord, updateActivityRecord, deleteActivityRecord } from '../../lib/firestore/activityRecords';
import ConfirmModal from '../../components/common/ConfirmModal';
import { resolveExclusionSettings } from '../../lib/utils/workingDayUtils';

import TodayHeader from './TodayDashboard/TodayHeader';
import GroupTabs from './TodayDashboard/GroupTabs';
import BeneficiaryList from './TodayDashboard/BeneficiaryList';
import RecordModal, { ModalState, RecordFormData } from './TodayDashboard/RecordModal';

export default function TodayDashboard() {
  const [activeModal, setActiveModal] = useState<ModalState | null>(null);
  const [selectedGroup, setSelectedGroup] = useState<string | null>(null);
  const [selectedDate, setSelectedDate] = useState<Date>(new Date());
  const [showCalendar, setShowCalendar] = useState(false);
  const [expandedBenId, setExpandedBenId] = useState<string | null>(null);
  const [calendarMonth, setCalendarMonth] = useState<Date>(new Date());
  const { isLoading, plans, beneficiaries, myMatchings, myGroups, todayRecords, holidays, workingDayConfig, templates, employees, monthlyActivities, refresh, fetchedDateStr } = useTodayDashboard(selectedDate);
  const { userData } = useAuth();
  // 활동기록 삭제는 firestore.rules 상 canWriteMenu(activityRecords | monthlyActivityReport) 만 된다.
  const { getPermission } = useEmployeeMenuPermissions();
  const canDeleteRecord =
    getPermission('activityRecords') === 'write' || getPermission('monthlyActivityReport') === 'write';
  const [currentTime, setCurrentTime] = useState(new Date());

  /**
   * 선택한 반은 "이 사람이 마지막으로 보던 탭"이라 기기에 남기는 게 맞다.
   * 다만 키에 기관을 넣는다 — 넣지 않으면 A기관에서 탈퇴하고 B기관에 가입했을 때
   * A의 반 이름이 선택된 채로 남아 B에서 빈 목록이 뜬다.
   */
  const groupStorageKey = userData?.organizationId
    ? `employee_selectedGroup_${userData.organizationId}`
    : null;

  useEffect(() => {
    if (!groupStorageKey) return;
    // 기관 구분이 없던 시절의 키는 더 이상 읽지 않고 정리만 한다(다른 기관 값일 수 있다).
    try { localStorage.removeItem('employee_selectedGroup'); } catch { /* noop */ }
    try { setSelectedGroup(localStorage.getItem(groupStorageKey) || null); } catch { /* noop */ }
  }, [groupStorageKey]);

  useEffect(() => {
    if (!groupStorageKey) return;
    try {
      if (selectedGroup) localStorage.setItem(groupStorageKey, selectedGroup);
      else localStorage.removeItem(groupStorageKey);
    } catch { /* noop */ }
  }, [groupStorageKey, selectedGroup]);

  const today = startOfDay(new Date());
  const sevenDaysAgo = addDays(today, -7);
  const isTodayDate = isSameDay(selectedDate, today);
  const isReadOnly = isBefore(startOfDay(selectedDate), sevenDaysAgo);

  useEffect(() => {
    const timer = setInterval(() => setCurrentTime(new Date()), 60000);
    return () => clearInterval(timer);
  }, []);

  const selectedDateStr = format(selectedDate, 'yyyy-MM-dd');

  /**
   * 운영일 판정 — 활동계획·활동기록 화면과 같은 기준(`resolveExclusionSettings`:
   * 설정 이력 → 기관 문서 → 기본값)을 쓴다. 주말을 무조건 휴무로 보면 주말 운영
   * 기관은 토요일에 열 때마다 금요일로 옮겨진다. 커스텀 휴일은 설정과 무관하게 휴일.
   */
  const isNonWorkingDay = useCallback((date: Date): boolean => {
    const dateStr = format(date, 'yyyy-MM-dd');
    const { excludeWeekends, excludeHolidays } = resolveExclusionSettings(
      workingDayConfig?.scheduleSettings ?? [],
      dateStr.slice(0, 7),
      workingDayConfig?.orgFallback,
    );
    if (excludeWeekends && isWeekend(date)) return true;
    if (workingDayConfig?.customHolidays?.[dateStr]) return true;
    return excludeHolidays && !!holidays[dateStr];
  }, [holidays, workingDayConfig]);

  const findNextWorkingDay = useCallback((fromDate: Date, direction: 'prev' | 'next'): Date => {
    const step = direction === 'prev' ? -1 : 1;
    let candidate = addDays(fromDate, step);
    let maxIterations = 14;
    while (maxIterations > 0) {
      if (!isNonWorkingDay(candidate)) return candidate;
      candidate = addDays(candidate, step);
      maxIterations--;
    }
    return candidate;
  }, [isNonWorkingDay]);

  /**
   * 오늘이 운영일이 아니면(주말·공휴일·기관 휴일) 최근 운영일로 열어 준다.
   *
   * 그냥 오늘로 열면 배정도 계획도 없는 빈 화면이 뜨는데, 왜 비었는지 알 수 없어
   * 직원이 ← 를 눌러 가며 찾아야 했다. 다만 **말없이 옮기지는 않는다** — 아래
   * 배너로 어느 날짜를 왜 보고 있는지 밝히고 '오늘 보기'로 돌아갈 길을 남긴다.
   *
   * 휴일 맵이 로드된 뒤에 판단해야 공휴일까지 반영된다(주말만 보고 먼저 옮기면
   * 공휴일에 또 빈 화면이 뜬다). 자동 이동은 한 번뿐이라, 사용자가 그 뒤 날짜를
   * 직접 고르면 다시 끼어들지 않는다.
   */
  const autoMovedRef = useRef(false);
  const [autoMovedFromToday, setAutoMovedFromToday] = useState(false);
  useEffect(() => {
    if (autoMovedRef.current || isLoading) return;
    autoMovedRef.current = true;
    const now = startOfDay(new Date());
    if (!isNonWorkingDay(now)) return;
    setSelectedDate(findNextWorkingDay(now, 'prev'));
    setAutoMovedFromToday(true);
  }, [isLoading, isNonWorkingDay, findNextWorkingDay]);

  const goToToday = () => {
    setSelectedDate(startOfDay(new Date()));
    setAutoMovedFromToday(false);
  };

  const currentMinutes = currentTime.getHours() * 60 + currentTime.getMinutes();

  const [recordData, setRecordData] = useState<RecordFormData>({
    bodyTemp: '36.5',
    supportContent: '',
    notes: '',
    startTime: '',
    endTime: '',
    attendance: 'present',
  });

  const [recordToDelete, setRecordToDelete] = useState<string | null>(null);

  // memo 된 BeneficiaryList 에 넘기는 핸들러 — useCallback 으로 안정화해 불필요한 리렌더 방지
  const handleOpenMatchingModal = useCallback((match: ClassMatching) => {
    setActiveModal({
      mode: 'create',
      source: 'matching',
      beneficiaryId: match.beneficiaryId,
      defaultStartTime: '',
      defaultEndTime: ''
    });
    setRecordData({
      bodyTemp: '36.5',
      supportContent: '',
      notes: '',
      startTime: '',
      endTime: '',
      attendance: 'present',
    });
  }, []);

  const handleOpenEditModal = useCallback((record: ActivityRecord) => {
    setActiveModal({
      mode: 'edit',
      source: 'matching',
      beneficiaryId: record.beneficiaryId,
      recordId: record.id,
      defaultStartTime: record.startTime || '',
      defaultEndTime: record.endTime || '',
    });
    setRecordData({
      bodyTemp: record.bodyTemp || '36.5',
      supportContent: record.supportContent || '',
      notes: record.specialNote || '',
      startTime: record.startTime || '',
      endTime: record.endTime || '',
      attendance: record.status === 'absent' ? 'absent' : 'present',
    });
  }, []);

  const handleSaveRecord = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeModal || !userData?.organizationId || !userData?.id) return;

    try {
      const ben = beneficiaries[activeModal.beneficiaryId];
      const todayStrFormat = format(selectedDate, 'yyyy-MM-dd');
      
      const isAbsent = recordData.attendance === 'absent';

      // 상태 결정:
      //  - 결석: 항상 'absent'
      //  - 출석(신규·편집 모두): 'pending_review'(관리자 검토 대기)
      // 관리자가 이미 확인(completed)한 기록을 고쳐도 검토 대기로 돌아간다 — firestore.rules 가
      // 작성자 경로의 결과 상태를 pending_review/absent 로 제한하므로, 기존 상태를 유지하면
      // 확인된 기록의 수정이 permission-denied 로 막힌다. (주간활동 앱과 동일)
      const statusPayload: { status: 'absent' | 'pending_review' } = {
        status: isAbsent ? 'absent' : 'pending_review',
      };

      const recordPayload = {
        beneficiaryId: activeModal.beneficiaryId,
        beneficiaryName: ben?.name || '알수없음',
        date: todayStrFormat,
        // 결석이면 등원/하원·활동내용은 비운다(무의미)
        startTime: isAbsent ? '' : recordData.startTime,
        endTime: isAbsent ? '' : recordData.endTime,
        programCategory: '',
        supportContent: isAbsent ? '' : recordData.supportContent,
        bodyTemp: recordData.bodyTemp,
        specialNote: recordData.notes, // 결석 사유도 여기에 저장
        paymentApproved: false,
        paymentModified: false,
        ...statusPayload,
      };

      const successMsg = isAbsent
        ? (activeModal.mode === 'edit' ? '결석 처리가 수정되었습니다.' : '결석으로 등록되었습니다.')
        : (activeModal.mode === 'edit' ? '활동 일지가 수정되었습니다.' : '활동 일지가 등록되었습니다.');

      if (activeModal.mode === 'edit' && activeModal.recordId) {
        await updateActivityRecord(activeModal.recordId, recordPayload);
        toast.success(successMsg);
      } else {
        await addActivityRecord(userData.organizationId, userData.id, recordPayload);
        toast.success(successMsg);
      }
      
      refresh();
      setActiveModal(null);
    } catch {
      toast.error('일지 저장에 실패했습니다.');
    }
  };

  const handleDeleteRecord = async () => {
    if (!recordToDelete) return;
    try {
      await deleteActivityRecord(recordToDelete);
      toast.success('활동 일지가 삭제되었습니다.');
      refresh();
    } catch {
      toast.error('일지 삭제에 실패했습니다.');
    } finally {
      setRecordToDelete(null);
    }
  };

  // memo 된 BeneficiaryList 에 넘기는 파생 컬렉션 — useMemo 로 참조 안정화 (조기 return 앞에서 계산해 hooks 규칙 준수)
  const filteredPlans = useMemo(
    () => (selectedGroup ? plans.filter(p => p.group === selectedGroup) : plans),
    [plans, selectedGroup]
  );
  const filteredMatchings = useMemo(
    () => (selectedGroup ? myMatchings.filter(m => m.group === selectedGroup) : myMatchings),
    [myMatchings, selectedGroup]
  );
  const matchingsByGroup = useMemo(
    () => filteredMatchings.reduce((acc, m) => {
      if (!acc[m.group]) acc[m.group] = [];
      acc[m.group].push(m);
      return acc;
    }, {} as Record<string, ClassMatching[]>),
    [filteredMatchings]
  );

  const isTransitioning = fetchedDateStr !== selectedDateStr;
  if (isLoading || isTransitioning) {
    return (
      <div className="flex justify-center items-center h-[50vh] animate-fade-in">
        <span className="animate-spin text-primary-500 text-3xl">⏳</span>
      </div>
    );
  }

  const handlePrevDay = () => setSelectedDate(findNextWorkingDay(selectedDate, 'prev'));
  const handleNextDay = () => setSelectedDate(findNextWorkingDay(selectedDate, 'next'));
  const handleDateSelect = (date: Date) => {
    setSelectedDate(startOfDay(date));
    setShowCalendar(false);
  };

  return (
    <div className="space-y-8 animate-fade-in pb-20">
      <TodayHeader
        selectedDate={selectedDate}
        onPrevDay={handlePrevDay}
        onNextDay={handleNextDay}
        onDateSelect={handleDateSelect}
        isReadOnly={isReadOnly}
        sevenDaysAgo={sevenDaysAgo}
        today={today}
        showCalendar={showCalendar}
        setShowCalendar={setShowCalendar}
        calendarMonth={calendarMonth}
        setCalendarMonth={setCalendarMonth}
      />

      {/* 오늘이 운영일이 아니라 자동으로 최근 운영일을 열었을 때 — 이유와 복귀 경로를 밝힌다 */}
      {autoMovedFromToday && !isTodayDate && (
        <div
          role="status"
          className="flex flex-wrap items-center gap-2 rounded-xl border border-amber-200 dark:border-amber-800/40 bg-amber-50 dark:bg-amber-900/20 px-4 py-3 text-sm text-amber-800 dark:text-amber-300"
        >
          <span>
            오늘({format(today, 'M월 d일(E)', { locale: ko })})은 운영일이 아니라
            최근 운영일 <strong>{format(selectedDate, 'M월 d일(E)', { locale: ko })}</strong>을 보여 드리고 있어요.
          </span>
          <button
            type="button"
            onClick={goToToday}
            aria-label="오늘 날짜로 이동"
            className="ml-auto shrink-0 rounded-lg bg-white dark:bg-surface-800 border border-amber-300 dark:border-amber-700 px-3 py-1 font-medium hover:bg-amber-100 dark:hover:bg-surface-700 transition-colors"
          >
            오늘 보기
          </button>
        </div>
      )}

      <GroupTabs
        myGroups={myGroups} 
        selectedGroup={selectedGroup} 
        onSelectGroup={setSelectedGroup} 
      />

      <BeneficiaryList
        matchingsByGroup={matchingsByGroup}
        beneficiaries={beneficiaries}
        todayRecords={todayRecords}
        monthlyActivities={monthlyActivities}
        expandedBenId={expandedBenId}
        setExpandedBenId={setExpandedBenId}
        currentUserId={userData?.id}
        templates={templates}
        filteredPlans={filteredPlans}
        isReadOnly={isReadOnly}
        handleOpenMatchingModal={handleOpenMatchingModal}
        handleOpenEditModal={handleOpenEditModal}
        setRecordToDelete={setRecordToDelete}
        canDeleteRecord={canDeleteRecord}
        employees={employees}
        isTodayDate={isTodayDate}
        currentMinutes={currentMinutes}
        targetDateStr={selectedDateStr}
      />

      {activeModal && (
        <RecordModal
          activeModal={activeModal}
          onClose={() => setActiveModal(null)}
          onSave={handleSaveRecord}
          isReadOnly={isReadOnly}
          recordData={recordData}
          setRecordData={setRecordData}
          beneficiaryName={beneficiaries[activeModal.beneficiaryId]?.name || '미지정'}
        />
      )}

      <ConfirmModal
        open={!!recordToDelete}
        onCancel={() => setRecordToDelete(null)}
        onConfirm={handleDeleteRecord}
        title="기록 삭제"
        message="이 활동 기록을 삭제하시겠습니까?"
        confirmText="삭제"
        cancelText="취소"
        confirmColor="danger"
      />
    </div>
  );
}
