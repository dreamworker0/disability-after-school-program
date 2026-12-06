import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import type { ActivityRecord } from '../../types/activityRecord';
import type { ClassMatching } from '../../types/classMatching';

/**
 * 직원 홈 저장 시 보내는 status.
 *
 * firestore.rules 는 메뉴 쓰기 권한이 없는 작성자의 결과 status 를 null/pending_review/absent 로
 * 제한한다. 편집 때 status 를 빼고 보내면 관리자가 확인한(completed) 기록의 status 가 그대로 남아
 * 수정이 permission-denied 로 막힌다 — 그래서 편집도 항상 pending_review/absent 를 보낸다.
 */

const { addActivityRecord, updateActivityRecord } = vi.hoisted(() => ({
  addActivityRecord: vi.fn(),
  updateActivityRecord: vi.fn(),
}));

vi.mock('../../lib/firestore/activityRecords', () => ({
  addActivityRecord,
  updateActivityRecord,
  deleteActivityRecord: vi.fn(),
}));

vi.mock('../../lib/toast', () => ({
  default: { success: vi.fn(), error: vi.fn() },
}));

vi.mock('../../hooks/useAuth', () => ({
  useAuth: () => ({
    user: { uid: 'emp-1' },
    userData: { welcomeDismissed: true, organizationId: 'org-a', id: 'emp-1' },
  }),
}));

const completedRecord = {
  id: 'rec-1',
  beneficiaryId: 'ben-1',
  beneficiaryName: '홍길동',
  date: '2026-05-07',
  startTime: '14:00',
  endTime: '16:00',
  supportContent: '산책',
  specialNote: '',
  bodyTemp: '36.5',
  status: 'completed',
  createdBy: 'emp-1',
} as unknown as ActivityRecord;

const matching = { beneficiaryId: 'ben-1', group: '1반' } as unknown as ClassMatching;

// 목록·모달은 이 테스트의 관심사가 아니다 — 편집/신규 진입과 저장만 노출하는 얇은 대역으로 바꾼다.
vi.mock('../../components/employee/TodayDashboard/BeneficiaryList', () => ({
  default: (props: {
    handleOpenEditModal: (r: ActivityRecord) => void;
    handleOpenMatchingModal: (m: ClassMatching) => void;
  }) => (
    <div>
      <button type="button" onClick={() => props.handleOpenEditModal(completedRecord)}>편집 열기</button>
      <button type="button" onClick={() => props.handleOpenMatchingModal(matching)}>신규 열기</button>
    </div>
  ),
}));

vi.mock('../../components/employee/TodayDashboard/RecordModal', () => ({
  default: (props: {
    onSave: (e: React.FormEvent) => void;
    setRecordData: React.Dispatch<React.SetStateAction<{ attendance: 'present' | 'absent' }>>;
  }) => (
    <form onSubmit={props.onSave}>
      <button type="button" onClick={() => props.setRecordData((d) => ({ ...d, attendance: 'absent' }))}>
        결석으로
      </button>
      <button type="submit">저장</button>
    </form>
  ),
}));

vi.mock('../../hooks/useTodayDashboard', () => ({
  useTodayDashboard: () => ({
    isLoading: false,
    plans: [],
    beneficiaries: { 'ben-1': { id: 'ben-1', name: '홍길동' } },
    myMatchings: [matching],
    myGroups: ['1반'],
    todayRecords: [completedRecord],
    holidays: {},
    workingDayConfig: undefined,
    templates: [],
    employees: [],
    monthlyActivities: [],
    refresh: vi.fn(),
    fetchedDateStr: '2026-05-07',
  }),
}));

import TodayDashboard from '../../components/employee/TodayDashboard';

const renderDashboard = () =>
  render(
    <MemoryRouter>
      <TodayDashboard />
    </MemoryRouter>,
  );

describe('TodayDashboard — 저장 시 status', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // Date 만 고정한다(목요일). 타이머까지 가짜로 두면 저장 promise 가 흘러가지 않는다.
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 4, 7, 15, 0));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('확인된(completed) 기록을 출석으로 고치면 pending_review 를 보낸다', async () => {
    renderDashboard();
    fireEvent.click(screen.getByRole('button', { name: '편집 열기' }));
    fireEvent.click(screen.getByRole('button', { name: '저장' }));

    await waitFor(() => expect(updateActivityRecord).toHaveBeenCalledTimes(1));
    expect(updateActivityRecord).toHaveBeenCalledWith(
      'rec-1',
      expect.objectContaining({ status: 'pending_review' }),
    );
    expect(addActivityRecord).not.toHaveBeenCalled();
  });

  it('편집에서 결석으로 바꾸면 absent 를 보낸다', async () => {
    renderDashboard();
    fireEvent.click(screen.getByRole('button', { name: '편집 열기' }));
    fireEvent.click(screen.getByRole('button', { name: '결석으로' }));
    fireEvent.click(screen.getByRole('button', { name: '저장' }));

    await waitFor(() => expect(updateActivityRecord).toHaveBeenCalledTimes(1));
    expect(updateActivityRecord).toHaveBeenCalledWith(
      'rec-1',
      expect.objectContaining({ status: 'absent' }),
    );
  });

  it('신규 출석 기록은 pending_review 로 만든다', async () => {
    renderDashboard();
    fireEvent.click(screen.getByRole('button', { name: '신규 열기' }));
    fireEvent.click(screen.getByRole('button', { name: '저장' }));

    await waitFor(() => expect(addActivityRecord).toHaveBeenCalledTimes(1));
    expect(addActivityRecord).toHaveBeenCalledWith(
      'org-a',
      'emp-1',
      expect.objectContaining({ status: 'pending_review' }),
    );
  });
});
