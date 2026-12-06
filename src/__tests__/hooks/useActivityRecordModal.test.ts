import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';

/**
 * 활동기록 작성 핵심 플로우 통합 테스트.
 *
 * E2E activity-flow(인증 후 활동기록 작성)는 앱이 에뮬레이터 연결 코드를 갖추기 전까지
 * 브라우저 레벨로 자동화할 수 없어, 대신 기록 생성/수정 로직을 담은 훅을
 * Firestore mock 위에서 검증한다. 핵심 의도는 "기록이 status: 'completed' 로 저장되는가",
 * 그리고 "온라인 동시편집 충돌 시 기관 범위(orgId)로 최신본을 재조회하는가" 이다.
 */

const mockAddActivityRecord = vi.fn();
const mockUpdateActivityRecord = vi.fn();
const mockGetActivityRecordById = vi.fn();

vi.mock('../../lib/firestore/activityRecords', () => {
  // 훅이 `err instanceof ActivityRecordConflictError` 로 분기하므로
  // mock 도 동일하게 instanceof 가능한 클래스를 노출해야 한다.
  class ActivityRecordConflictError extends Error {}
  return {
    addActivityRecord: (...args: any[]) => mockAddActivityRecord(...args),
    updateActivityRecord: (...args: any[]) => mockUpdateActivityRecord(...args),
    getActivityRecordById: (...args: any[]) => mockGetActivityRecordById(...args),
    ActivityRecordConflictError,
  };
});

const mockGetPrograms = vi.fn();
vi.mock('../../lib/firestore/programs', () => ({
  getPrograms: (...args: any[]) => mockGetPrograms(...args),
}));

const mockToastSuccess = vi.fn();
const mockToastError = vi.fn();
vi.mock('../../lib/toast', () => ({
  default: {
    success: (...args: any[]) => mockToastSuccess(...args),
    error: (...args: any[]) => mockToastError(...args),
  },
}));

vi.mock('../../lib/logger', () => ({
  logger: { error: vi.fn(), info: vi.fn(), warn: vi.fn() },
}));

import { useActivityRecordModal } from '../../hooks/useActivityRecordModal';
import { ActivityRecordConflictError } from '../../lib/firestore/activityRecords';
import type { ActivityRecord } from '../../types/activityRecord';

const ORG = 'org1';
const USER = 'u1';
const DATE = '2026-06-01';

function makeProps(overrides: Partial<Parameters<typeof useActivityRecordModal>[0]> = {}) {
  return {
    isOpen: true,
    selectedDate: DATE,
    selectedClient: 'c1',
    clientGroup: 'A반',
    plans: [],
    records: [] as ActivityRecord[],
    setRecords: vi.fn(),
    beneficiaries: [{ id: 'c1', name: '홍길동', orgId: ORG }] as unknown as Parameters<typeof useActivityRecordModal>[0]['beneficiaries'],
    employees: [],
    organizationId: ORG,
    userId: USER,
    ...overrides,
  };
}

describe('useActivityRecordModal — 활동기록 작성 플로우', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetPrograms.mockResolvedValue([]);
    mockAddActivityRecord.mockResolvedValue('new-doc-id');
    mockUpdateActivityRecord.mockResolvedValue('2026-06-01T10:00:00.000Z');
    mockGetActivityRecordById.mockResolvedValue(null);
  });

  it('handleSaveAll: 빈 슬롯에 대해 status="completed" 기록을 일괄 생성한다', async () => {
    const setRecords = vi.fn();
    const { result } = renderHook(() => useActivityRecordModal(makeProps({ setRecords })));

    await act(async () => {
      await result.current.handleSaveAll();
    });

    // 기본 6개 슬롯(REQUIRED_SLOTS)에 대해 신규 기록 생성
    expect(mockAddActivityRecord).toHaveBeenCalledTimes(6);
    for (const call of mockAddActivityRecord.mock.calls) {
      const [orgId, userId, data] = call;
      expect(orgId).toBe(ORG);
      expect(userId).toBe(USER);
      expect(data.status).toBe('completed');
      expect(data.date).toBe(DATE);
      expect(data.beneficiaryId).toBe('c1');
    }
    expect(setRecords).toHaveBeenCalled();
    expect(mockToastSuccess).toHaveBeenCalled();
  });

  it('handleAddOrUpdate: 신규 기록을 status="completed" 로 추가한다', async () => {
    const { result } = renderHook(() => useActivityRecordModal(makeProps()));

    await act(async () => {
      await result.current.handleAddOrUpdate(undefined, undefined, '오전', 'supportContent', '산책 및 신변처리 지원');
    });

    expect(mockAddActivityRecord).toHaveBeenCalledTimes(1);
    const [orgId, userId, data] = mockAddActivityRecord.mock.calls[0];
    expect(orgId).toBe(ORG);
    expect(userId).toBe(USER);
    expect(data.status).toBe('completed');
    expect(data.supportContent).toBe('산책 및 신변처리 지원');
    expect(data.timeSlot).toBe('오전');
  });

  it('handleAddOrUpdate: 기존 기록 수정 시 updatedAt 토큰과 함께 status="completed" 로 갱신한다', async () => {
    const existing = {
      id: 'r1',
      orgId: ORG,
      beneficiaryId: 'c1',
      date: DATE,
      timeSlot: '오전',
      status: 'pending_review',
      updatedAt: '2026-06-01T09:00:00.000Z',
    } as unknown as ActivityRecord;

    const { result } = renderHook(() =>
      useActivityRecordModal(makeProps({ records: [existing] })),
    );

    await act(async () => {
      await result.current.handleAddOrUpdate(existing, undefined, '오전', 'supportContent', '수정된 내용');
    });

    expect(mockUpdateActivityRecord).toHaveBeenCalledTimes(1);
    const [id, patch, token] = mockUpdateActivityRecord.mock.calls[0];
    expect(id).toBe('r1');
    expect(patch.supportContent).toBe('수정된 내용');
    expect(patch.status).toBe('completed');
    // 온라인 동시편집 가드용 updatedAt 토큰 전달
    expect(token).toBe('2026-06-01T09:00:00.000Z');
    expect(mockAddActivityRecord).not.toHaveBeenCalled();
  });

  it('handleAddOrUpdate(programCategory): 분류표에 없는 프로그램이면 저장하지 않고 분류 지정 모달을 연다', async () => {
    const { result } = renderHook(() => useActivityRecordModal(makeProps()));

    await act(async () => {
      await result.current.handleAddOrUpdate(undefined, undefined, '오전', 'programCategory', '바리스타');
    });

    // 즉시 저장하지 않는다 — 대분류/중분류 지정 후 콜백으로 저장
    expect(mockAddActivityRecord).not.toHaveBeenCalled();
    expect(result.current.newProgramModalOpen).toBe(true);
    expect(result.current.pendingNewPrograms).toEqual([
      { subCategory: '바리스타', mainCategory: '기타', midCategory: '' },
    ]);
    expect(typeof result.current.submitCallback).toBe('function');

    // 모달 저장 콜백을 실행하면 실제 기록이 생성된다
    await act(async () => {
      await result.current.submitCallback!();
    });
    expect(mockAddActivityRecord).toHaveBeenCalledTimes(1);
    const [, , data] = mockAddActivityRecord.mock.calls[0];
    expect(data.programCategory).toBe('바리스타');
    expect(data.timeSlot).toBe('오전');
    expect(data.status).toBe('completed');
  });

  it('handleAddOrUpdate(programCategory): 이미 분류표에 있는 프로그램이면 모달 없이 즉시 저장한다', async () => {
    mockGetPrograms.mockResolvedValue([
      { id: 'p1', orgId: ORG, subCategory: '공원산책', midCategory: '', mainCategory: '외부', isActive: true, createdAt: '' },
    ]);
    const { result } = renderHook(() => useActivityRecordModal(makeProps()));

    // 프로그램 목록이 로드될 때까지 대기
    await waitFor(() => expect(result.current.programs.length).toBe(1));

    await act(async () => {
      await result.current.handleAddOrUpdate(undefined, undefined, '오전', 'programCategory', '공원산책');
    });

    expect(result.current.newProgramModalOpen).toBe(false);
    expect(mockAddActivityRecord).toHaveBeenCalledTimes(1);
    const [, , data] = mockAddActivityRecord.mock.calls[0];
    expect(data.programCategory).toBe('공원산책');
  });

  it('handleAddOrUpdate: 동시편집 충돌 시 기관 범위(orgId)로 최신본을 재조회한다', async () => {
    const existing = {
      id: 'r1',
      orgId: ORG,
      beneficiaryId: 'c1',
      date: DATE,
      timeSlot: '오전',
      status: 'completed',
      updatedAt: '2026-06-01T09:00:00.000Z',
    } as unknown as ActivityRecord;

    mockUpdateActivityRecord.mockRejectedValueOnce(new ActivityRecordConflictError('conflict'));

    const { result } = renderHook(() =>
      useActivityRecordModal(makeProps({ records: [existing] })),
    );

    await act(async () => {
      await result.current.handleAddOrUpdate(existing, undefined, '오전', 'supportContent', '나중에 쓴 값');
    });

    await waitFor(() => {
      expect(mockGetActivityRecordById).toHaveBeenCalledTimes(1);
    });
    // 새 시그니처: (orgId, id) — 교차조직 방어 포함
    expect(mockGetActivityRecordById).toHaveBeenCalledWith(ORG, 'r1');
    // 충돌은 무음 덮어쓰기 금지 → 사용자에게 안내 토스트
    expect(mockToastError).toHaveBeenCalled();
  });
});
