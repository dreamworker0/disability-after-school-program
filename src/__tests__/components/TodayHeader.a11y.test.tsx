/**
 * TodayHeader 접근성 회귀 테스트.
 *
 * 직원이 매일 쓰는 '하루 활동' 화면의 날짜 이동 버튼은 아이콘만 들어 있어, 접근 가능한
 * 이름이 없으면 스크린리더가 전부 "버튼"으로만 읽는다. 장애인 서비스 앱에서 주 이동 수단이
 * 이름 없는 버튼이면 화면을 쓸 수 없다.
 */
import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import React from 'react';
import TodayHeader from '../../components/employee/TodayDashboard/TodayHeader';

vi.mock('lucide-react', () => ({
  ChevronLeft: () => <span data-testid="icon-left" />,
  ChevronRight: () => <span data-testid="icon-right" />,
  Calendar: () => <span data-testid="icon-calendar" />,
  Lock: () => <span data-testid="icon-lock" />,
}));

const TODAY = new Date('2026-06-15T00:00:00');

function renderHeader(showCalendar = false) {
  return render(
    <TodayHeader
      selectedDate={TODAY}
      onPrevDay={vi.fn()}
      onNextDay={vi.fn()}
      onDateSelect={vi.fn()}
      isReadOnly={false}
      sevenDaysAgo={new Date('2026-06-08T00:00:00')}
      today={TODAY}
      showCalendar={showCalendar}
      setShowCalendar={vi.fn()}
      calendarMonth={TODAY}
      setCalendarMonth={vi.fn()}
    />
  );
}

describe('TodayHeader — 접근성', () => {
  it('날짜 이동 버튼에 접근 가능한 이름이 있다', () => {
    renderHeader();

    expect(screen.getByRole('button', { name: '이전 날짜 보기' })).toBeTruthy();
    expect(screen.getByRole('button', { name: '다음 날짜 보기' })).toBeTruthy();
  });

  it('달력 팝업의 월 이동 버튼에도 접근 가능한 이름이 있다', () => {
    renderHeader(true);

    expect(screen.getByRole('button', { name: '이전 달 보기' })).toBeTruthy();
    expect(screen.getByRole('button', { name: '다음 달 보기' })).toBeTruthy();
  });

  it('아이콘만 들어 있는 버튼이 이름 없이 남아 있지 않다', () => {
    renderHeader(true);

    for (const btn of screen.getAllByRole('button')) {
      const accessibleName = btn.getAttribute('aria-label') ?? btn.textContent?.trim() ?? '';
      expect(accessibleName).not.toBe('');
    }
  });

  it('달력 트리거가 팝업 상태를 aria 로 알린다', () => {
    const { unmount } = renderHeader(false);
    expect(screen.getByRole('button', { expanded: false })).toBeTruthy();
    unmount();

    renderHeader(true);
    expect(screen.getByRole('button', { expanded: true })).toBeTruthy();
    expect(screen.getByRole('dialog', { name: '날짜 선택' })).toBeTruthy();
  });
});
