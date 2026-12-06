/**
 * useActivityPlanGroupModal — 활동계획 달력에서 반(group) 칸을 눌러 여는 '반 계획' 모달 흐름.
 *
 * 열 때: 반 구성원이 쓰는 하루 계획틀별로 그 날 저장된 프로그램을 채우고, 계획틀 밖 시간대 계획은 임의 슬롯으로 시드.
 * 저장: 입력을 구성원별 계획으로 펼쳐 대분류/중분류를 붙인 뒤, 미등록 프로그램 관문을 거쳐 날짜+반 단위로 교체 저장.
 * 초기화: 확인을 받고 날짜+반의 계획을 모두 비운다.
 *
 * 계산은 lib/activityPlanManagerSelectors 의 순수 함수가 하고, 여기서는 상태와 저장만 다룬다.
 * useActivityPlanManager 에서 분리한 응집 단위 — 동작은 동일하다.
 */
import { useState } from 'react';
import type React from 'react';
import { format } from 'date-fns';
import toast from '../../lib/toast';
import { replaceGroupActivityPlansBatch } from '../../lib/firestore/activityPlans';
import { enrichPlanCategory, type ProgramCategory } from '../../lib/activityPlanProgramCategory';
import {
  buildGroupModalInit,
  buildGroupPlans,
  type GroupCustomSlotRow,
  type GroupFormData,
} from '../../lib/activityPlanManagerSelectors';
import { logger } from '../../lib/logger';
import type { ConfirmOptions } from '../../store/useConfirmStore';
import type { ActivityPlan, ActivityPlanFormData } from '../../types/activityPlan';
import type { BeneficiaryMonthlyActivity } from '../../types/beneficiaryMonthlyActivity';
import type { ClassMatching } from '../../types/classMatching';
import type { DailyPlanTemplate } from '../../types/dailyPlanTemplate';

/** 반 계획 모달의 임의 슬롯 행 id 생성 */
const genCustomSlotId = () => Math.random().toString(36).substring(2, 9);

type ConfirmFn = (options: ConfirmOptions) => Promise<boolean | string | null>;

interface Options {
  userData: { organizationId?: string | null; id?: string } | null | undefined;
  plans: ActivityPlan[];
  classMatchings: ClassMatching[];
  beneficiaryActivities: BeneficiaryMonthlyActivity[];
  dailyPlanTemplatesData: DailyPlanTemplate[];
  programCategoryMap: Map<string, ProgramCategory>;
  /** 미등록 프로그램 관문 (useNewProgramGate) */
  checkAndSubmit: (plans: ActivityPlanFormData[], exec: () => Promise<void>) => void;
  /** 저장 후 해당 날짜 계획만 부분 재조회 */
  refetchDates: (dates: (string | undefined)[]) => void;
  confirm: ConfirmFn;
  /** 반 모달을 열 때 단건 모달은 닫는다 */
  closeSinglePlanModal: () => void;
}

export function useActivityPlanGroupModal({
  userData, plans, classMatchings, beneficiaryActivities, dailyPlanTemplatesData, programCategoryMap,
  checkAndSubmit, refetchDates, confirm, closeSinglePlanModal,
}: Options) {
  const [isGroupModalOpen, setIsGroupModalOpen] = useState(false);
  const [isGroupEditing, setIsGroupEditing] = useState(false);
  const [selectedGroupModal, setSelectedGroupModal] = useState<{ date: Date; group: string } | null>(null);
  const [groupFormData, setGroupFormData] = useState<GroupFormData>({});
  // 계획틀에 없는 요일/추가 시간대에 입력하는 임의 슬롯 (tmplId 별). 자체 시작·종료 시간 보유.
  const [groupCustomSlots, setGroupCustomSlots] = useState<Record<string, GroupCustomSlotRow[]>>({});

  const handleGroupClick = (e: React.MouseEvent, date: Date, group: string) => {
    e.stopPropagation();
    const init = buildGroupModalInit(
      { date, group, plans, classMatchings, beneficiaryActivities, templates: dailyPlanTemplatesData },
      genCustomSlotId,
    );
    setSelectedGroupModal({ date, group });
    setGroupFormData(init.formData);
    setGroupCustomSlots(init.customSlots);
    closeSinglePlanModal();
    setIsGroupModalOpen(true);
    setIsGroupEditing(false);
  };

  const handleGroupClear = async () => {
    if (!selectedGroupModal || !userData?.organizationId || !userData?.id) return;
    const dateStr = format(selectedGroupModal.date, 'yyyy-MM-dd');
    const group = selectedGroupModal.group;
    const ok = await confirm({
      title: '일정 초기화',
      message: `${dateStr} ${group}반의 모든 일정을 초기화하시겠습니까?`,
      confirmText: '초기화',
      confirmColor: 'danger',
    });
    if (!ok) return;

    try {
      await replaceGroupActivityPlansBatch(userData.organizationId, dateStr, group, [], userData.id);
      toast.success('일정이 초기화되었습니다.');
      setGroupFormData({});
      setGroupCustomSlots({});
      setIsGroupEditing(false);
      refetchDates([dateStr]);
    } catch (err) {
      logger.error('Group clear error:', err);
      toast.error('일정 초기화 중 오류가 발생했습니다.');
    }
  };

  const handleGroupSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedGroupModal || !userData?.organizationId || !userData?.id) return;
    const orgId = userData.organizationId;
    const uid = userData.id;
    const dateStr = format(selectedGroupModal.date, 'yyyy-MM-dd');
    const group = selectedGroupModal.group;

    const newPlans = buildGroupPlans(
      { date: selectedGroupModal.date, group, classMatchings, beneficiaryActivities, templates: dailyPlanTemplatesData },
      groupFormData,
      groupCustomSlots,
    );
    // 저장 직전 각 계획에 프로그램 대분류/중분류를 denormalize (삭제 후 복원용)
    const plansToSave = newPlans.map(p => enrichPlanCategory(p, programCategoryMap));

    const exec = async () => {
      try {
        await replaceGroupActivityPlansBatch(orgId, dateStr, group, plansToSave, uid);
        toast.success(group + '반 일정이 저장되었습니다.');
        setIsGroupEditing(false);
        refetchDates([dateStr]);
      } catch (err) {
        logger.error(err);
        toast.error('일정 저장에 실패했습니다.');
      }
    };
    checkAndSubmit(plansToSave, exec);
  };

  return {
    isGroupModalOpen, setIsGroupModalOpen,
    isGroupEditing, setIsGroupEditing,
    selectedGroupModal, setSelectedGroupModal,
    groupFormData, setGroupFormData,
    groupCustomSlots, setGroupCustomSlots,
    handleGroupClick, handleGroupSubmit, handleGroupClear,
  };
}
