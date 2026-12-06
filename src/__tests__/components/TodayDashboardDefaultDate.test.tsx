/**
 * TodayDashboard — 기본 날짜와 반 선택 저장 키
 *
 * 1) 오늘이 운영일이 아니면(주말·공휴일) 그냥 오늘로 열어 빈 화면을 보여 주는 대신
 *    최근 운영일로 열되, **왜 그 날짜인지 밝히고 오늘로 돌아갈 길을 남긴다.**
 * 2) 선택한 반은 기기에 남기되 키에 기관을 넣는다 — 안 넣으면 기관을 옮겼을 때
 *    이전 기관의 반이 선택된 채로 남아 빈 목록이 뜬다.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<Record<string, unknown>>('react-router-dom');
  return { ...actual, useNavigate: () => vi.fn() };
});

let mockOrgId: string | null = 'org-A';
vi.mock('../../hooks/useAuth', () => ({
  useAuth: () => ({
    user: { uid: 'emp-1' },
    userData: { welcomeDismissed: true, organizationId: mockOrgId, id: 'emp-1' },
  }),
}));

let mockHookReturn: Record<string, unknown> = {};
vi.mock('../../hooks/useTodayDashboard', () => ({
  useTodayDashboard: () => mockHookReturn,
}));

import TodayDashboard from '../../components/employee/TodayDashboard';

const renderDashboard = () => render(<MemoryRouter><TodayDashboard /></MemoryRouter>);

const baseHookReturn = (fetchedDateStr: string) => ({
  isLoading: false,
  plans: [],
  beneficiaries: {},
  myMatchings: [],
  myGroups: ['A', 'B'],
  todayRecords: [],
  holidays: {} as Record<string, string>,
  templates: [],
  employees: [],
  monthlyActivities: [],
  refresh: vi.fn(),
  fetchedDateStr,
});

describe('TodayDashboard — 비운영일 기본 날짜', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockOrgId = 'org-A';
    localStorage.clear();
  });
  afterEach(() => {
    vi.useRealTimers();
    localStorage.clear();
  });

  it('평일에 열면 오늘 그대로 두고 안내를 띄우지 않는다', () => {
    // 2026-05-07 (목)
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 4, 7));
    mockHookReturn = baseHookReturn('2026-05-07');

    renderDashboard();

    expect(screen.queryByRole('status')).toBeNull();
    expect(screen.queryByText('오늘 보기')).toBeNull();
  });

  it('토요일에 열면 최근 운영일(금요일)로 열고 이유를 밝힌다', () => {
    // 2026-05-09 (토) → 2026-05-08 (금)
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 4, 9));
    mockHookReturn = baseHookReturn('2026-05-08');

    renderDashboard();

    const banner = screen.getByRole('status');
    expect(banner.textContent).toContain('운영일이 아니라');
    expect(banner.textContent).toContain('5월 8일(금)');
    expect(screen.getByLabelText('오늘 날짜로 이동')).toBeDefined();
  });

  it('공휴일이면 주말이 아니어도 최근 운영일로 연다', () => {
    // 2026-05-05 (화, 어린이날) → 2026-05-04 (월)
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 4, 5));
    mockHookReturn = { ...baseHookReturn('2026-05-04'), holidays: { '2026-05-05': '어린이날' } };

    renderDashboard();

    const banner = screen.getByRole('status');
    expect(banner.textContent).toContain('5월 4일(월)');
  });

  it('연휴면 휴일을 건너뛰고 그 앞 운영일까지 거슬러 간다', () => {
    // 2026-05-11(월)이 휴일, 2026-05-09~10 주말 → 2026-05-08(금)
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 4, 11));
    mockHookReturn = { ...baseHookReturn('2026-05-08'), holidays: { '2026-05-11': '임시공휴일' } };

    renderDashboard();

    expect(screen.getByRole('status').textContent).toContain('5월 8일(금)');
  });

  it("'오늘 보기'를 누르면 오늘로 돌아가고 안내가 사라진다", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 4, 9)); // 토
    mockHookReturn = baseHookReturn('2026-05-08');

    renderDashboard();
    expect(screen.getByRole('status')).toBeDefined();

    // 오늘(토)로 돌아가면 조회 날짜가 바뀌어 잠시 전환 상태가 된다
    fireEvent.click(screen.getByLabelText('오늘 날짜로 이동'));

    expect(screen.queryByRole('status')).toBeNull();
  });

  /** 설정 이력 한 건 — 이 달부터 주말·공휴일 제외 여부 */
  const scheduleSetting = (excludeWeekends: boolean, excludeHolidays = true) => ({
    id: 's1', effectiveFrom: '2026-01', excludeWeekends, excludeHolidays,
  });

  it('주말 운영 기관(설정 이력 excludeWeekends=false)은 토요일에 열어도 오늘 그대로 둔다', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 4, 9)); // 토
    mockHookReturn = {
      ...baseHookReturn('2026-05-09'),
      workingDayConfig: { scheduleSettings: [scheduleSetting(false)], orgFallback: {}, customHolidays: {} },
    };

    renderDashboard();

    // 옮겼다면 조회 날짜(5/9)와 달라 로딩 상태가 되고 헤더가 안 보인다
    expect(screen.getByText('2026년 5월 9일 (토요일)')).toBeDefined();
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('설정 이력이 없으면 기관 문서의 excludeWeekends=false 를 따른다 (다른 화면과 같은 폴백)', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 4, 10)); // 일
    mockHookReturn = {
      ...baseHookReturn('2026-05-10'),
      workingDayConfig: { scheduleSettings: [], orgFallback: { excludeWeekends: false }, customHolidays: {} },
    };

    renderDashboard();

    expect(screen.getByText('2026년 5월 10일 (일요일)')).toBeDefined();
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('공휴일 운영 기관은 공휴일에도 옮기지 않지만, 기관 커스텀 휴일에는 옮긴다', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 4, 5)); // 화, 어린이날
    mockHookReturn = {
      ...baseHookReturn('2026-05-05'),
      holidays: { '2026-05-05': '어린이날' },
      workingDayConfig: { scheduleSettings: [scheduleSetting(true, false)], orgFallback: {}, customHolidays: {} },
    };
    const { unmount } = renderDashboard();
    expect(screen.getByText('2026년 5월 5일 (화요일)')).toBeDefined();
    expect(screen.queryByRole('status')).toBeNull();
    unmount();

    // 2026-05-07(목)이 기관 휴일 → 2026-05-06(수)
    vi.setSystemTime(new Date(2026, 4, 7));
    mockHookReturn = {
      ...baseHookReturn('2026-05-06'),
      workingDayConfig: { scheduleSettings: [scheduleSetting(true, false)], orgFallback: {}, customHolidays: { '2026-05-07': '기관 창립기념일' } },
    };
    renderDashboard();
    expect(screen.getByRole('status').textContent).toContain('5월 6일(수)');
  });

  it('휴일 데이터가 아직 로딩 중이면 날짜를 옮기지 않는다 (공휴일 반영 후 판단)', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 4, 9)); // 토
    mockHookReturn = { ...baseHookReturn('2026-05-09'), isLoading: true };

    renderDashboard();

    // 로딩 스피너만 뜨고 안내 배너는 없다
    expect(screen.queryByRole('status')).toBeNull();
  });
});

describe('TodayDashboard — 반 선택 저장 키의 기관 구분', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 4, 7)); // 목
    mockHookReturn = baseHookReturn('2026-05-07');
  });
  afterEach(() => {
    vi.useRealTimers();
    localStorage.clear();
  });

  /** 선택된 반 탭 (aria-pressed 로 노출) */
  const selectedTab = () =>
    screen.getAllByRole('button', { pressed: true }).map(b => b.textContent);

  it('기관별 키에 저장된 반을 복원한다', () => {
    mockOrgId = 'org-A';
    localStorage.setItem('employee_selectedGroup_org-A', 'A');

    renderDashboard();

    expect(selectedTab()).toEqual(['A반']);
  });

  it('다른 기관의 저장값은 읽지 않는다 (기관 이동 후 빈 목록 방지)', () => {
    mockOrgId = 'org-B';
    localStorage.setItem('employee_selectedGroup_org-A', 'A');

    renderDashboard();

    // org-B 에서는 아무 반도 선택되지 않고 '전체'가 선택 상태여야 한다
    expect(selectedTab()).toEqual(['전체']);
    expect(localStorage.getItem('employee_selectedGroup_org-B')).toBeNull();
    // 다른 기관 값은 건드리지 않는다
    expect(localStorage.getItem('employee_selectedGroup_org-A')).toBe('A');
  });

  it('기관 구분이 없던 예전 키는 읽지 않고 정리한다', () => {
    mockOrgId = 'org-B';
    localStorage.setItem('employee_selectedGroup', 'A');

    renderDashboard();

    expect(selectedTab()).toEqual(['전체']);
    expect(localStorage.getItem('employee_selectedGroup')).toBeNull();
  });

  it('반을 고르면 기관별 키로 저장한다', () => {
    mockOrgId = 'org-A';
    renderDashboard();

    fireEvent.click(screen.getByRole('button', { name: 'B반' }));

    expect(localStorage.getItem('employee_selectedGroup_org-A')).toBe('B');
    expect(localStorage.getItem('employee_selectedGroup')).toBeNull();
  });
});
