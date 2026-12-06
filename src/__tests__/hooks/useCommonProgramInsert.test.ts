/**
 * useCommonProgramInsert — 활동기록 '공통 프로그램(일정 삽입)' 흐름 (useActivityRecordManager 에서 분리)
 *
 * 삽입 계획(planCommonProgramInsert)은 lib 테스트가 고정하므로 여기선 모킹하고,
 * 그 계획을 Firestore 쓰기·낙관적 병합·감사 로그·미등록 프로그램 게이트로 옮기는 오케스트레이션을 검증한다.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useState } from 'react';
import type { ActivityRecord } from '../../types/activityRecord';
import type { ClassMatching } from '../../types/classMatching';
import type { Beneficiary } from '../../types/beneficiary';
import type { Program } from '../../types/program';
import type { MemberInsertPlan, MemberInsertParams } from '../../lib/commonProgramInsert';

const mockAdd = vi.fn();
const mockUpdate = vi.fn();
const mockDelete = vi.fn();
vi.mock('../../lib/firestore/activityRecords', () => ({
  addActivityRecord: (...a: unknown[]) => mockAdd(...a),
  updateActivityRecord: (...a: unknown[]) => mockUpdate(...a),
  deleteActivityRecord: (...a: unknown[]) => mockDelete(...a),
}));
const mockAddLog = vi.fn();
vi.mock('../../lib/firestore/programChangeLogs', () => ({
  addProgramChangeLog: (...a: unknown[]) => mockAddLog(...a),
}));
const mockGetPrograms = vi.fn();
vi.mock('../../lib/firestore/programs', () => ({
  getPrograms: (...a: unknown[]) => mockGetPrograms(...a),
}));
const planByMember: Record<string, MemberInsertPlan> = {};
vi.mock('../../lib/commonProgramInsert', () => ({
  planCommonProgramInsert: (params: MemberInsertParams) => planByMember[params.beneficiaryId],
}));
const toastError = vi.fn();
const toastSuccess = vi.fn();
vi.mock('../../lib/toast', () => ({ default: { error: (...a: unknown[]) => toastError(...a), success: (...a: unknown[]) => toastSuccess(...a) } }));
vi.mock('../../lib/logger', () => ({ logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() } }));

import { useCommonProgramInsert } from '../../hooks/activityRecord/useCommonProgramInsert';

const record = (id: string, extra: Partial<ActivityRecord> = {}): ActivityRecord => ({
  id, orgId: 'org-1', beneficiaryId: 'b1', beneficiaryName: '김하나', date: '2026-10-05',
  timeSlot: '오전', startTime: '09:00', endTime: '12:00', programCategory: '체육', supportContent: '',
  paymentApproved: false, paymentModified: false, createdBy: 'u1', createdAt: '', updatedAt: '', ...extra,
});
const matching = (beneficiaryId: string, group: string): ClassMatching => ({
  id: `m-${beneficiaryId}`, organizationId: 'org-1', yearMonth: '2026-10', group, beneficiaryId, staffId: 's1',
});
const beneficiary = (id: string, name: string): Beneficiary => ({
  id, orgId: 'org-1', name, birthDate: '', gender: '남', allottedHours: 66, disabilityType: '발달',
  isActive: true, createdAt: '', updatedAt: '',
});
const program = (subCategory: string): Program => ({
  id: `p-${subCategory}`, orgId: 'org-1', subCategory, midCategory: '', mainCategory: '기타', isActive: true, createdAt: '',
});

const USER = { organizationId: 'org-1', id: 'u1', name: '관리자' };
const PARAMS = { date: '2026-10-05', group: 'A', startTime: '10:00', endTime: '11:00', program: ' 미술 ', reason: '외부 강사' };

function setup(opts: { programs?: Program[]; userData?: typeof USER | null; initialRecords?: ActivityRecord[] } = {}) {
  const setProgramObjects = vi.fn();
  const hook = renderHook(() => {
    const [records, setRecords] = useState<ActivityRecord[]>(opts.initialRecords ?? [record('r-old'), record('r1')]);
    const api = useCommonProgramInsert({
      userData: opts.userData === undefined ? USER : opts.userData,
      records, setRecords,
      plans: [], monthlyActivities: [], dailyPlanTemplatesData: [], fallbackTemplate: [],
      classMatchings: [matching('b1', 'A'), matching('b2', 'A'), matching('b3', 'B')],
      beneficiaries: [beneficiary('b1', '김하나'), beneficiary('b2', '이두리'), beneficiary('b3', '박세나')],
      programObjects: opts.programs ?? [program('미술')],
      setProgramObjects,
    });
    return { api, records };
  });
  return { hook, setProgramObjects };
}

describe('useCommonProgramInsert', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // b1: 기존 기록 r1 을 쪼개고 r-old 는 지움 / b2: 공백에 새로 생성
    planByMember.b1 = {
      kind: 'split', overlapCount: 1, deletes: ['r-old'],
      updates: [{ id: 'r1', piece: { timeSlot: '오전', startTime: '09:00', endTime: '10:00', programCategory: '체육' } }],
      creates: [{ timeSlot: '오전', startTime: '10:00', endTime: '11:00', programCategory: '미술' }],
    };
    planByMember.b2 = {
      kind: 'create', overlapCount: 0, deletes: [], updates: [],
      creates: [{ timeSlot: '오전', startTime: '10:00', endTime: '11:00', programCategory: '미술' }],
    };
    let seq = 0;
    mockAdd.mockImplementation(async () => `new-${++seq}`);
    mockUpdate.mockResolvedValue(undefined);
    mockDelete.mockResolvedValue(undefined);
    mockAddLog.mockResolvedValue(undefined);
  });

  it('반 목록은 매칭의 반 이름을 가나다순으로 준다', () => {
    const { hook } = setup();
    expect(hook.result.current.api.commonProgramGroups).toEqual(['A', 'B']);
  });

  it('미리보기는 그 반 구성원만, 계획 종류에 따라 요약한다', () => {
    const { hook } = setup();
    const preview = hook.result.current.api.getCommonProgramInsertPreview('A', '2026-10-05', '10:00', '11:00', '미술');
    expect(preview.map(p => [p.name, p.kind])).toEqual([['김하나', 'split'], ['이두리', 'create']]);
  });

  it('등록된 프로그램이면 계획대로 쓰고, 로컬 기록에 병합하고, 감사 로그를 남긴 뒤 모달을 닫는다', async () => {
    const { hook } = setup();
    act(() => hook.result.current.api.setIsCommonProgramModalOpen(true));

    await act(async () => {
      await hook.result.current.api.handleCommonProgramSubmit(PARAMS);
    });

    expect(mockDelete).toHaveBeenCalledWith('r-old');
    expect(mockUpdate).toHaveBeenCalledWith('r1', {
      timeSlot: '오전', startTime: '09:00', endTime: '10:00', programCategory: '체육', status: 'completed',
    });
    expect(mockAdd).toHaveBeenCalledTimes(2);
    expect(mockAdd).toHaveBeenCalledWith('org-1', 'u1', expect.objectContaining({
      date: '2026-10-05', beneficiaryId: 'b2', beneficiaryName: '이두리', programCategory: '미술',
      startTime: '10:00', endTime: '11:00', status: 'completed', paymentApproved: false, paymentModified: false,
    }));

    // 낙관적 병합: r-old 삭제, r1 수정(확인 완료), 새 기록 2건 추가
    const records = hook.result.current.records;
    expect(records.map(r => r.id).sort()).toEqual(['new-1', 'new-2', 'r1']);
    expect(records.find(r => r.id === 'r1')).toMatchObject({ endTime: '10:00', status: 'completed' });

    expect(mockAddLog).toHaveBeenCalledWith('org-1', expect.objectContaining({
      date: '2026-10-05', yearMonth: '2026-10', group: 'A', timeSlots: ['10:00~11:00'], newProgram: '미술',
      reason: '외부 강사', affectedCount: 2, changedByUid: 'u1', changedByName: '관리자',
    }));
    expect(toastSuccess).toHaveBeenCalledWith('2명에게 10:00~11:00 미술 일정을 적용했습니다.');
    expect(hook.result.current.api.isCommonProgramModalOpen).toBe(false);
  });

  it('감사 로그 기록이 실패해도 적용 자체는 성공으로 끝난다', async () => {
    mockAddLog.mockRejectedValue(new Error('log down'));
    const { hook } = setup();

    await act(async () => {
      await hook.result.current.api.handleCommonProgramSubmit(PARAMS);
    });

    expect(toastSuccess).toHaveBeenCalledTimes(1);
    expect(toastError).not.toHaveBeenCalled();
  });

  it('쓰기가 실패하면 실패를 알리고, 모달을 열어 둔 채 로컬 기록·감사 로그를 건드리지 않는다', async () => {
    mockUpdate.mockRejectedValue(new Error('permission-denied'));
    const { hook } = setup();
    act(() => hook.result.current.api.setIsCommonProgramModalOpen(true));

    await act(async () => {
      await hook.result.current.api.handleCommonProgramSubmit(PARAMS);
    });

    expect(toastError).toHaveBeenCalledWith('일정 적용에 실패했습니다.');
    expect(hook.result.current.api.isCommonProgramModalOpen).toBe(true);
    expect(hook.result.current.records.map(r => r.id)).toEqual(['r-old', 'r1']);
    expect(mockAddLog).not.toHaveBeenCalled();
  });

  it('분류표에 없는 프로그램이면 쓰기 전에 분류 지정 모달을 띄우고, 확인 콜백이 실제 적용을 한다', async () => {
    const { hook } = setup({ programs: [program('체육')] });

    await act(async () => {
      await hook.result.current.api.handleCommonProgramSubmit(PARAMS);
    });

    expect(mockAdd).not.toHaveBeenCalled();
    expect(hook.result.current.api.newProgramModalOpen).toBe(true);
    expect(hook.result.current.api.pendingNewPrograms).toEqual([{ subCategory: '미술', mainCategory: '기타', midCategory: '' }]);

    const callback = hook.result.current.api.submitCallback;
    expect(callback).toBeTypeOf('function');
    await act(async () => {
      await callback?.();
    });
    expect(mockAdd).toHaveBeenCalledTimes(2);
    expect(toastSuccess).toHaveBeenCalledTimes(1);
  });

  it('분류표 비교는 앞뒤 공백을 무시한다', async () => {
    const { hook } = setup({ programs: [program('  미술 ')] });
    await act(async () => {
      await hook.result.current.api.handleCommonProgramSubmit(PARAMS);
    });
    expect(hook.result.current.api.newProgramModalOpen).toBe(false);
    expect(mockAdd).toHaveBeenCalled();
  });

  it.each([
    ['시작 시간 없음', { startTime: '' }],
    ['시작 ≥ 종료', { startTime: '11:00', endTime: '10:00' }],
    ['프로그램명 공백', { program: '   ' }],
  ])('%s 이면 입력 오류를 알리고 아무것도 쓰지 않는다', async (_label, override) => {
    const { hook } = setup();
    await act(async () => {
      await hook.result.current.api.handleCommonProgramSubmit({ ...PARAMS, ...override });
    });
    expect(toastError).toHaveBeenCalledWith('시작·종료 시간과 프로그램명을 올바르게 입력하세요.');
    expect(mockAdd).not.toHaveBeenCalled();
  });

  it('반 구성원이 없으면 알리고 아무것도 쓰지 않는다', async () => {
    const { hook } = setup();
    await act(async () => {
      await hook.result.current.api.handleCommonProgramSubmit({ ...PARAMS, group: '없는반' });
    });
    expect(toastError).toHaveBeenCalledWith('반 구성원이 없습니다.');
    expect(mockAdd).not.toHaveBeenCalled();
  });

  it('기관 정보가 없으면 조용히 무시한다', async () => {
    const { hook } = setup({ userData: null });
    await act(async () => {
      await hook.result.current.api.handleCommonProgramSubmit(PARAMS);
    });
    expect(toastError).not.toHaveBeenCalled();
    expect(mockAdd).not.toHaveBeenCalled();
  });

  it('신규 프로그램 등록 뒤에는 분류표를 다시 읽어 반영한다', async () => {
    const fresh = [program('미술'), program('도예')];
    mockGetPrograms.mockResolvedValue(fresh);
    const { hook, setProgramObjects } = setup();

    await act(async () => {
      hook.result.current.api.handleNewProgramSuccess();
    });

    expect(mockGetPrograms).toHaveBeenCalledWith('org-1');
    expect(setProgramObjects).toHaveBeenCalledWith(fresh);
  });
});
