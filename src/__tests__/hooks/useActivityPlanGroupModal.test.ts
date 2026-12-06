/**
 * useActivityPlanGroupModal + useNewProgramGate — 활동계획 '반 계획' 모달 흐름 (useActivityPlanManager 에서 분리)
 *
 * 초기값·저장 데이터 계산은 lib 테스트(activityPlanManagerSelectors)가 고정하므로, 여기선
 * 모달 상태 전이·교체 저장 호출·대분류 denormalize·미등록 프로그램 관문·초기화 확인을 검증한다.
 * 관문(useNewProgramGate)은 매니저 훅과 같은 방식으로 실제로 조합해서 쓴다.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import type React from 'react';
import type { ActivityPlan } from '../../types/activityPlan';
import type { BeneficiaryMonthlyActivity } from '../../types/beneficiaryMonthlyActivity';
import type { ClassMatching } from '../../types/classMatching';
import type { DailyPlanTemplate } from '../../types/dailyPlanTemplate';
import type { ProgramCategory } from '../../lib/activityPlanProgramCategory';

const mockReplace = vi.fn();
vi.mock('../../lib/firestore/activityPlans', () => ({
  replaceGroupActivityPlansBatch: (...a: unknown[]) => mockReplace(...a),
}));
const toastError = vi.fn();
const toastSuccess = vi.fn();
vi.mock('../../lib/toast', () => ({ default: { error: (...a: unknown[]) => toastError(...a), success: (...a: unknown[]) => toastSuccess(...a) } }));
vi.mock('../../lib/logger', () => ({ logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() } }));

import { useActivityPlanGroupModal } from '../../hooks/activityPlan/useActivityPlanGroupModal';
import { useNewProgramGate } from '../../hooks/activityPlan/useNewProgramGate';

const plan = (id: string, extra: Partial<ActivityPlan> = {}): ActivityPlan => ({
  id, orgId: 'org-1', date: '2026-10-05', createdBy: 'u1', createdAt: '', updatedAt: '', ...extra,
});
const matching = (beneficiaryId: string, group: string): ClassMatching => ({
  id: `m-${beneficiaryId}`, organizationId: 'org-1', yearMonth: '2026-10', group, beneficiaryId, staffId: 's1',
});
const activity = (beneficiaryId: string, dailyPlanTemplateId: string): BeneficiaryMonthlyActivity => ({
  id: `a-${beneficiaryId}`, orgId: 'org-1', beneficiaryId, yearMonth: '2026-10', dailyPlanTemplateId,
  cityHoursEnabled: false, updatedAt: '',
});
const TEMPLATE: DailyPlanTemplate = {
  id: 't1', orgId: 'org-1', label: '기본형', createdAt: '', updatedAt: '',
  slots: [{ id: 's1', name: '오전', startTime: '10:00', endTime: '12:00' }, { id: 's2', name: '오후', startTime: '13:00', endTime: '15:00' }],
};
const MON = new Date(2026, 9, 5);
const USER = { organizationId: 'org-1', id: 'u1' };
const CATEGORY_MAP = new Map<string, ProgramCategory>([['미술', { main: '외부', mid: '예술' }]]);

const fakeEvent = () => ({ stopPropagation: vi.fn(), preventDefault: vi.fn() }) as unknown as React.MouseEvent & React.FormEvent;

function setup(opts: { known?: string[]; plans?: ActivityPlan[]; confirmResult?: boolean; userData?: typeof USER | null } = {}) {
  const refetchDates = vi.fn();
  const closeSinglePlanModal = vi.fn();
  const confirm = vi.fn().mockResolvedValue(opts.confirmResult ?? true);
  const plans = opts.plans ?? [plan('p1', { group: 'A', beneficiaryId: 'b1', timeSlot: '오전', program: '미술' })];
  const hook = renderHook(() => {
    const gate = useNewProgramGate({
      orgId: opts.userData === null ? null : USER.organizationId,
      knownProgramNames: new Set(opts.known ?? ['미술', '체육']),
      plans,
    });
    const modal = useActivityPlanGroupModal({
      userData: opts.userData === undefined ? USER : opts.userData,
      plans,
      classMatchings: [matching('b1', 'A'), matching('b2', 'A'), matching('b3', 'B')],
      beneficiaryActivities: [activity('b1', 't1'), activity('b2', 't1'), activity('b3', 't1')],
      dailyPlanTemplatesData: [TEMPLATE],
      programCategoryMap: CATEGORY_MAP,
      checkAndSubmit: gate.checkAndSubmit,
      refetchDates,
      confirm,
      closeSinglePlanModal,
    });
    return { gate, modal };
  });
  return { hook, refetchDates, closeSinglePlanModal, confirm };
}

describe('useActivityPlanGroupModal', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockReplace.mockResolvedValue(undefined);
  });

  it('반 칸을 누르면 단건 모달을 닫고, 그 날 저장된 값으로 채운 반 모달을 보기 모드로 연다', () => {
    const { hook, closeSinglePlanModal } = setup();
    const e = fakeEvent();

    act(() => hook.result.current.modal.handleGroupClick(e, MON, 'A'));

    const m = hook.result.current.modal;
    expect(e.stopPropagation).toHaveBeenCalled();
    expect(closeSinglePlanModal).toHaveBeenCalled();
    expect(m.isGroupModalOpen).toBe(true);
    expect(m.isGroupEditing).toBe(false);
    expect(m.selectedGroupModal).toEqual({ date: MON, group: 'A' });
    expect(m.groupFormData).toEqual({ t1: { 오전: '미술', 오후: '' } });
    expect(m.groupCustomSlots).toEqual({ t1: [] });
  });

  it('저장: 구성원별로 펼쳐 대분류/중분류를 붙여 날짜+반 단위로 교체 저장하고, 그 날짜만 재조회한다', async () => {
    const { hook, refetchDates } = setup();
    act(() => hook.result.current.modal.handleGroupClick(fakeEvent(), MON, 'A'));
    act(() => {
      hook.result.current.modal.setIsGroupEditing(true);
      hook.result.current.modal.setGroupFormData({ t1: { 오전: '미술', 오후: '체육' } });
    });

    await act(async () => {
      await hook.result.current.modal.handleGroupSubmit(fakeEvent());
    });

    expect(mockReplace).toHaveBeenCalledTimes(1);
    const [orgId, date, group, saved, uid] = mockReplace.mock.calls[0];
    expect([orgId, date, group, uid]).toEqual(['org-1', '2026-10-05', 'A', 'u1']);
    expect(saved).toHaveLength(4); // 구성원 2명 × 슬롯 2개 (반 B 의 b3 제외)
    expect(saved).toContainEqual(expect.objectContaining({ beneficiaryId: 'b2', timeSlot: '오전', program: '미술', programMainCategory: '외부', programMidCategory: '예술' }));
    expect(toastSuccess).toHaveBeenCalledWith('A반 일정이 저장되었습니다.');
    expect(hook.result.current.modal.isGroupEditing).toBe(false);
    expect(refetchDates).toHaveBeenCalledWith(['2026-10-05']);
  });

  it('분류표에 없는 프로그램이 있으면 저장하지 않고 분류 지정 모달을 띄운 뒤, 확인 콜백으로 저장한다', async () => {
    const { hook } = setup({ known: ['미술'] });
    act(() => hook.result.current.modal.handleGroupClick(fakeEvent(), MON, 'A'));
    act(() => hook.result.current.modal.setGroupFormData({ t1: { 오전: '미술', 오후: '도예' } }));

    await act(async () => {
      await hook.result.current.modal.handleGroupSubmit(fakeEvent());
    });

    expect(mockReplace).not.toHaveBeenCalled();
    expect(hook.result.current.gate.newProgramModalOpen).toBe(true);
    expect(hook.result.current.gate.pendingNewPrograms).toEqual([{ subCategory: '도예', mainCategory: '기타', midCategory: '' }]);

    await act(async () => {
      await hook.result.current.gate.submitCallback?.();
    });
    expect(mockReplace).toHaveBeenCalledTimes(1);
  });

  it('저장이 실패하면 실패를 알리고 편집 모드를 유지한다', async () => {
    mockReplace.mockRejectedValue(new Error('permission-denied'));
    const { hook, refetchDates } = setup();
    act(() => hook.result.current.modal.handleGroupClick(fakeEvent(), MON, 'A'));
    act(() => hook.result.current.modal.setIsGroupEditing(true));

    await act(async () => {
      await hook.result.current.modal.handleGroupSubmit(fakeEvent());
    });

    expect(toastError).toHaveBeenCalledWith('일정 저장에 실패했습니다.');
    expect(hook.result.current.modal.isGroupEditing).toBe(true);
    expect(refetchDates).not.toHaveBeenCalled();
  });

  it('초기화: 확인하면 날짜+반 계획을 빈 목록으로 교체하고 입력을 비운다', async () => {
    const { hook, confirm, refetchDates } = setup();
    act(() => hook.result.current.modal.handleGroupClick(fakeEvent(), MON, 'A'));

    await act(async () => {
      await hook.result.current.modal.handleGroupClear();
    });

    expect(confirm).toHaveBeenCalledWith(expect.objectContaining({ title: '일정 초기화', confirmColor: 'danger' }));
    expect(mockReplace).toHaveBeenCalledWith('org-1', '2026-10-05', 'A', [], 'u1');
    expect(hook.result.current.modal.groupFormData).toEqual({});
    expect(hook.result.current.modal.groupCustomSlots).toEqual({});
    expect(refetchDates).toHaveBeenCalledWith(['2026-10-05']);
  });

  it('초기화 확인을 취소하면 아무것도 지우지 않는다', async () => {
    const { hook } = setup({ confirmResult: false });
    act(() => hook.result.current.modal.handleGroupClick(fakeEvent(), MON, 'A'));

    await act(async () => {
      await hook.result.current.modal.handleGroupClear();
    });

    expect(mockReplace).not.toHaveBeenCalled();
    expect(hook.result.current.modal.groupFormData).toEqual({ t1: { 오전: '미술', 오후: '' } });
  });

  it('반 모달을 열지 않았거나 로그인 정보가 없으면 저장·초기화하지 않는다', async () => {
    const { hook } = setup();
    await act(async () => {
      await hook.result.current.modal.handleGroupSubmit(fakeEvent());
      await hook.result.current.modal.handleGroupClear();
    });
    expect(mockReplace).not.toHaveBeenCalled();

    const noUser = setup({ userData: null });
    act(() => noUser.hook.result.current.modal.handleGroupClick(fakeEvent(), MON, 'A'));
    await act(async () => {
      await noUser.hook.result.current.modal.handleGroupSubmit(fakeEvent());
    });
    expect(mockReplace).not.toHaveBeenCalled();
  });
});

describe('useNewProgramGate', () => {
  const probe = (program: string) => ({ date: '2026-10-05', program });

  it('미등록 프로그램이 없으면 바로 실행한다', () => {
    const exec = vi.fn().mockResolvedValue(undefined);
    const { result } = renderHook(() => useNewProgramGate({ orgId: 'org-1', knownProgramNames: new Set(['미술']), plans: [] }));
    act(() => result.current.checkAndSubmit([probe('미술')], exec));
    expect(exec).toHaveBeenCalledTimes(1);
    expect(result.current.newProgramModalOpen).toBe(false);
  });

  it('삭제된 프로그램이 계획에 남긴 대분류가 있으면 그 값으로 기본값을 채운다', () => {
    const exec = vi.fn();
    const plans = [plan('old', { program: '도예', programMainCategory: '외부', programMidCategory: '공예' })];
    const { result } = renderHook(() => useNewProgramGate({ orgId: 'org-1', knownProgramNames: new Set(), plans }));
    act(() => result.current.checkAndSubmit([probe('도예')], exec));
    expect(exec).not.toHaveBeenCalled();
    expect(result.current.pendingNewPrograms).toEqual([{ subCategory: '도예', mainCategory: '외부', midCategory: '공예' }]);
  });

  it('기관이 없으면 아무것도 하지 않는다', () => {
    const exec = vi.fn();
    const { result } = renderHook(() => useNewProgramGate({ orgId: undefined, knownProgramNames: new Set(), plans: [] }));
    act(() => result.current.checkAndSubmit([probe('미술')], exec));
    expect(exec).not.toHaveBeenCalled();
    expect(result.current.newProgramModalOpen).toBe(false);
  });
});
