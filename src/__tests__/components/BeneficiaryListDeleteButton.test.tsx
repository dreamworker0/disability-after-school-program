import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import BeneficiaryList from '../../components/employee/TodayDashboard/BeneficiaryList';
import type { ActivityRecord } from '../../types/activityRecord';
import type { Beneficiary } from '../../types/beneficiary';
import type { ClassMatching } from '../../types/classMatching';

/**
 * 직원 홈 '내 기록 삭제' 버튼(감사 #16).
 *
 * firestore.rules 는 활동기록 삭제를 canWriteMenu(activityRecords | monthlyActivityReport) 에만
 * 허용한다. 작성자라는 이유만으로는 지울 수 없어서, 권한 없는 직원에게 버튼을 보이면 누를 때마다
 * '삭제에 실패했습니다'가 떴다. 버튼은 권한이 있을 때만 보인다. 수정 버튼은 그대로 둔다.
 */

const matching = { id: 'm-1', beneficiaryId: 'ben-1', group: '1반' } as unknown as ClassMatching;
const myRecord = {
  id: 'rec-1',
  beneficiaryId: 'ben-1',
  beneficiaryName: '홍길동',
  date: '2026-05-07',
  startTime: '14:00',
  endTime: '16:00',
  supportContent: '산책',
  status: 'pending_review',
  createdBy: 'emp-1',
} as unknown as ActivityRecord;

const renderList = (canDeleteRecord: boolean) =>
  render(
    <BeneficiaryList
      matchingsByGroup={{ '1반': [matching] }}
      beneficiaries={{ 'ben-1': { id: 'ben-1', name: '홍길동' } as unknown as Beneficiary }}
      todayRecords={[myRecord]}
      monthlyActivities={[]}
      expandedBenId="ben-1"
      setExpandedBenId={vi.fn()}
      currentUserId="emp-1"
      templates={[]}
      filteredPlans={[]}
      isReadOnly={false}
      handleOpenMatchingModal={vi.fn()}
      handleOpenEditModal={vi.fn()}
      setRecordToDelete={vi.fn()}
      canDeleteRecord={canDeleteRecord}
      employees={{}}
      isTodayDate
      currentMinutes={15 * 60}
      targetDateStr="2026-05-07"
    />,
  );

describe('BeneficiaryList — 내 기록 삭제 버튼', () => {
  it('삭제 권한이 없으면 삭제 버튼이 없고 수정 버튼은 있다', () => {
    renderList(false);
    expect(screen.getByTitle('내 기록 수정')).toBeInTheDocument();
    expect(screen.queryByTitle('내 기록 삭제')).not.toBeInTheDocument();
  });

  it('삭제 권한이 있으면 삭제 버튼이 보인다', () => {
    renderList(true);
    expect(screen.getByTitle('내 기록 삭제')).toBeInTheDocument();
  });
});
