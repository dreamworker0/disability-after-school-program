import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';

// 외부 의존성 Mock 설정
const mockGetBeneficiaries = vi.fn();
const mockGetOrganizationMembers = vi.fn();
const mockGetOrganization = vi.fn();
const mockGetClassMatchings = vi.fn();
const mockGetDailyPlanTemplates = vi.fn();
const mockGetGroupsForYearMonth = vi.fn();
const mockSaveClassMatchings = vi.fn();
const mockDeleteClassMatching = vi.fn();

vi.mock('../../lib/firestore/beneficiaries', () => ({
    getBeneficiaries: (...args: any[]) => mockGetBeneficiaries(...args),
}));

vi.mock('../../lib/firestore', () => ({
    getOrganizationMembers: (...args: any[]) => mockGetOrganizationMembers(...args),
    getOrganization: (...args: any[]) => mockGetOrganization(...args),
    updateOrganization: vi.fn(),
}));

const mockSaveClassMatchingsAndGroups = vi.fn();
vi.mock('../../lib/firestore/classMatchings', () => ({
    getClassMatchings: (...args: any[]) => mockGetClassMatchings(...args),
    saveClassMatchings: (...args: any[]) => mockSaveClassMatchings(...args),
    saveClassMatchingsAndGroups: (...args: any[]) => mockSaveClassMatchingsAndGroups(...args),
    deleteClassMatching: (...args: any[]) => mockDeleteClassMatching(...args),
}));

vi.mock('../../lib/firestore/dailyPlanTemplates', () => ({
    getDailyPlanTemplates: (...args: any[]) => mockGetDailyPlanTemplates(...args),
}));

const mockGetBeneficiaryMonthlyActivitiesByMonth = vi.fn();
vi.mock('../../lib/firestore/beneficiaryMonthlyActivities', () => ({
    getBeneficiaryMonthlyActivitiesByMonth: (...args: any[]) => mockGetBeneficiaryMonthlyActivitiesByMonth(...args),
}));

const mockGetScheduleSettings = vi.fn();
vi.mock('../../lib/firestore/scheduleSettings', () => ({
    getScheduleSettings: (...args: any[]) => mockGetScheduleSettings(...args),
}));

const mockGetCustomHolidays = vi.fn();
vi.mock('../../lib/firestore/holidays', () => ({
    getCustomHolidays: (...args: any[]) => mockGetCustomHolidays(...args),
}));

const mockFetchPublicHolidays = vi.fn();
vi.mock('../../lib/holidayApi', () => ({
    fetchPublicHolidays: (...args: any[]) => mockFetchPublicHolidays(...args),
}));

vi.mock('../../lib/groupHistory', () => ({
    getGroupsForYearMonth: (...args: any[]) => mockGetGroupsForYearMonth(...args),
}));

vi.mock('../../hooks/useAuth', () => ({
    useAuth: () => ({
        userData: { organizationId: 'org1', name: 'Admin', email: 'admin@test.com' },
    }),
}));

const mockToastError = vi.fn();
const mockToastSuccess = vi.fn();
vi.mock('../../lib/toast', () => ({
    default: {
        error: (...args: any[]) => mockToastError(...args),
        success: (...args: any[]) => mockToastSuccess(...args),
    },
}));

vi.mock('../../lib/logger', () => ({
    logger: {
        error: vi.fn(),
        warn: vi.fn(),
        info: vi.fn(),
    },
}));

// Hook 임포트
import { useClassMatchingManager } from '../../hooks/useClassMatchingManager';
import { DELETED_BENEFICIARY_LABEL } from '../../lib/beneficiaryUtils';

describe('useClassMatchingManager', () => {
    beforeEach(() => {
        vi.clearAllMocks();

        // 기본 Mock 반환값 설정
        mockGetBeneficiaries.mockResolvedValue([
            { id: 'b1', name: '홍길동', isActive: true, registrationDate: '2023-01-01' },
            { id: 'b2', name: '김철수', isActive: true, registrationDate: '2023-01-01' },
        ]);
        mockGetOrganizationMembers.mockResolvedValue([
            { id: 's1', name: '선생님1', role: 'staff' },
            { id: 's2', name: '선생님2', role: 'staff' },
        ]);
        mockGetOrganization.mockResolvedValue({ id: 'org1', name: '테스트 기관' });
        mockGetGroupsForYearMonth.mockReturnValue(['A반', 'B반']);
        mockGetDailyPlanTemplates.mockResolvedValue([]);
        mockGetBeneficiaryMonthlyActivitiesByMonth.mockResolvedValue([]);
        mockGetScheduleSettings.mockResolvedValue([]);
        mockGetCustomHolidays.mockResolvedValue([]);
        mockFetchPublicHolidays.mockResolvedValue({});
    });

    describe('초기 데이터 로딩 및 이전 달 이월 로직', () => {
        it('이번 달 매칭이 없고 이전 달 매칭이 있으면 temp- ID로 이월한다', async () => {
            // 이번 달 데이터 없음
            mockGetClassMatchings.mockImplementation((orgId, yearMonth) => {
                if (yearMonth.endsWith('-05')) return Promise.resolve([]); // 현재 달이 5월이라고 가정 (테스트 환경에 따라 다름)
                return Promise.resolve([]); // 기본적으로 빈 배열
            });

            // 임의의 년월을 강제로 맞추기보다, getClassMatchings 호출 순서를 기반으로 mock
            mockGetClassMatchings
                .mockResolvedValueOnce([]) // 이번 달: 없음
                .mockResolvedValueOnce([ // 이전 달: 이월 대상
                    { id: 'prev1', beneficiaryId: 'b1', group: 'A반', staffId: 's1', staffIds: ['s1'], organizationId: 'org1', yearMonth: '2023-04' }
                ]);

            const { result } = renderHook(() => useClassMatchingManager());

            await waitFor(() => {
                expect(result.current.loading).toBe(false);
            });

            const matchings = result.current.matchings;
            expect(matchings).toHaveLength(2); // b1, b2

            const b1Matching = matchings.find(m => m.beneficiaryId === 'b1');
            expect(b1Matching?.id).toMatch(/^temp-/); // 새 ID 생성 확인
            expect(b1Matching?.group).toBe('A반'); // 이전 달 데이터 유지 확인

            const b2Matching = matchings.find(m => m.beneficiaryId === 'b2');
            expect(b2Matching?.id).toMatch(/^temp-/); // 빈 템플릿 생성 확인
            expect(b2Matching?.group).toBe(''); // 빈 값
        });

        it('이번 달에 이미 매칭이 있으면 해당 데이터를 사용한다', async () => {
            mockGetClassMatchings
                .mockResolvedValueOnce([
                    { id: 'current1', beneficiaryId: 'b1', group: 'B반', staffId: 's2', staffIds: ['s2'], organizationId: 'org1', yearMonth: '2023-05' }
                ])
                .mockResolvedValueOnce([]); // 이전 달 무시됨

            const { result } = renderHook(() => useClassMatchingManager());

            await waitFor(() => {
                expect(result.current.loading).toBe(false);
            });

            const b1Matching = result.current.matchings.find(m => m.beneficiaryId === 'b1');
            expect(b1Matching?.id).toBe('current1'); // 기존 ID 유지
            expect(b1Matching?.group).toBe('B반');
        });
    });

    describe('isDirty 계산 (데이터 변경 감지)', () => {
        it('초기 로드 직후 (temp- ID 포함)에는 isDirty가 false이다', async () => {
            mockGetClassMatchings.mockResolvedValue([
                { id: 'current1', beneficiaryId: 'b1', group: 'A반', staffId: 's1', staffIds: ['s1'], organizationId: 'org1', yearMonth: '2023-05' }
            ]);
            
            const { result } = renderHook(() => useClassMatchingManager());
            await waitFor(() => expect(result.current.loading).toBe(false));

            expect(result.current.isDirty).toBe(false);
        });

        it('이용자의 반(group)을 변경하면 isDirty가 true가 된다', async () => {
            mockGetClassMatchings.mockResolvedValue([
                { id: 'current1', beneficiaryId: 'b1', group: 'A반', staffId: 's1', staffIds: ['s1'], organizationId: 'org1', yearMonth: '2023-05' }
            ]);
            
            const { result } = renderHook(() => useClassMatchingManager());
            await waitFor(() => expect(result.current.loading).toBe(false));

            act(() => {
                result.current.assignToGroup('b1', 'B반');
            });

            expect(result.current.isDirty).toBe(true);
        });
    });

    describe('반 배정 로직 (assignToGroup / removeFromGroup)', () => {
        it('반에 배정하면 group과 해당 반의 staffIds가 함께 연동된다', async () => {
            mockGetClassMatchings.mockResolvedValueOnce([
                { id: 'current1', beneficiaryId: 'b1', group: 'A반', staffId: 's1', staffIds: ['s1'], organizationId: 'org1', yearMonth: '2023-05' }
            ]).mockResolvedValueOnce([]);

            const { result } = renderHook(() => useClassMatchingManager());
            await waitFor(() => expect(result.current.loading).toBe(false));

            act(() => {
                result.current.assignToGroup('b2', 'A반');
            });

            const b2Matching = result.current.matchings.find(m => m.beneficiaryId === 'b2');
            expect(b2Matching?.group).toBe('A반');
            expect(b2Matching?.staffIds).toEqual(['s1']); // A반 담당자가 동기화됨
            expect(b2Matching?.staffId).toBe('s1');
        });

        it('미배정 처리 시 group, staffId, staffIds 모두 초기화된다', async () => {
            mockGetClassMatchings.mockResolvedValueOnce([
                { id: 'current1', beneficiaryId: 'b1', group: 'A반', staffId: 's1', staffIds: ['s1'], organizationId: 'org1', yearMonth: '2023-05' }
            ]).mockResolvedValueOnce([]);

            const { result } = renderHook(() => useClassMatchingManager());
            await waitFor(() => expect(result.current.loading).toBe(false));

            act(() => {
                result.current.removeFromGroup('b1');
            });

            const b1Matching = result.current.matchings.find(m => m.beneficiaryId === 'b1');
            expect(b1Matching?.group).toBe('');
            expect(b1Matching?.staffIds).toEqual([]);
            expect(b1Matching?.staffId).toBe('');
        });
    });

    describe('삭제된 이용자의 고아 매칭 처리', () => {
        const orphanRow = {
            id: 'orphan1', beneficiaryId: 'deleted-ben-id', group: 'A반',
            staffId: 's1', staffIds: ['s1'], organizationId: 'org1', yearMonth: '2023-05',
        };

        it('이용자 문서가 없는 매칭은 목록에 노출하지 않는다 (ID 표시 방지)', async () => {
            mockGetClassMatchings.mockResolvedValueOnce([
                { id: 'current1', beneficiaryId: 'b1', group: 'A반', staffId: 's1', staffIds: ['s1'], organizationId: 'org1', yearMonth: '2023-05' },
                orphanRow,
            ]).mockResolvedValueOnce([]);

            const { result } = renderHook(() => useClassMatchingManager());
            await waitFor(() => expect(result.current.loading).toBe(false));

            expect(result.current.matchings.some(m => m.beneficiaryId === 'deleted-ben-id')).toBe(false);
            expect(result.current.matchings).toHaveLength(2); // b1, b2 만
            expect(result.current.isDirty).toBe(false); // 화면 로드만으로 미저장 상태가 되지 않는다
        });

        it('저장 시 고아 매칭 ID가 삭제 대상으로 함께 전달된다', async () => {
            mockGetClassMatchings.mockResolvedValue([orphanRow]);
            mockSaveClassMatchingsAndGroups.mockResolvedValue(undefined);

            const { result } = renderHook(() => useClassMatchingManager());
            await waitFor(() => expect(result.current.loading).toBe(false));

            await act(async () => {
                await result.current.handleSaveAll();
            });

            const deletedIds = mockSaveClassMatchingsAndGroups.mock.calls[0][2];
            expect(deletedIds).toContain('orphan1');
        });

        it('이름을 찾지 못하면 문서 ID 대신 안내 문구를 반환한다', async () => {
            mockGetClassMatchings.mockResolvedValue([]);

            const { result } = renderHook(() => useClassMatchingManager());
            await waitFor(() => expect(result.current.loading).toBe(false));

            expect(result.current.getBeneficiaryName('unknown-id')).toBe(DELETED_BENEFICIARY_LABEL);
            expect(result.current.getBeneficiaryName('b1')).toBe('홍길동');
        });
    });

    describe('반별 담당 인력 교체 (setGroupStaffs)', () => {
        it('반 전체 담당인력 교체 시 동일 반의 모든 이용자의 staffId(s)가 동기화된다', async () => {
            mockGetClassMatchings.mockResolvedValueOnce([
                { id: 'current1', beneficiaryId: 'b1', group: 'A반', staffId: 's1', staffIds: ['s1'], organizationId: 'org1', yearMonth: '2023-05' },
                { id: 'current2', beneficiaryId: 'b2', group: 'A반', staffId: 's1', staffIds: ['s1'], organizationId: 'org1', yearMonth: '2023-05' }
            ]).mockResolvedValueOnce([]);

            const { result } = renderHook(() => useClassMatchingManager());
            await waitFor(() => expect(result.current.loading).toBe(false));

            act(() => {
                result.current.setGroupStaffs('A반', ['s1', 's2']);
            });

            const matchings = result.current.matchings;
            expect(matchings.find(m => m.beneficiaryId === 'b1')?.staffIds).toEqual(['s1', 's2']);
            expect(matchings.find(m => m.beneficiaryId === 'b2')?.staffIds).toEqual(['s1', 's2']);
            expect(matchings.find(m => m.beneficiaryId === 'b1')?.staffId).toBe('s1'); // 첫 번째 요소
        });
    });

    /**
     * 반별 일정 입력 패널은 무조건 오늘로 열렸다. 기관이 운영하지 않는 날(주말·공휴일·
     * 기관 휴일)에는 계획틀에 시간대가 없어 빈 패널이 뜨는데 왜 비었는지 알 수 없었다.
     * 보고 있는 달 안에서 가장 자연스러운 운영일로 열되, 옮겼으면 그 사실을 알린다.
     */
    describe('반별 일정 기본 날짜 (planDate)', () => {
        // 2026-08-16 = 일요일
        beforeEach(() => {
            vi.useFakeTimers({ shouldAdvanceTime: true });
            vi.setSystemTime(new Date(2026, 7, 16));
            mockGetClassMatchings.mockResolvedValue([]);
        });
        afterEach(() => vi.useRealTimers());

        const ready = async () => {
            const { result } = renderHook(() => useClassMatchingManager());
            await waitFor(() => expect(result.current.loading).toBe(false));
            await waitFor(() => expect(result.current.planDate).not.toBe(''));
            return result;
        };

        it('일요일에 열면 최근 운영일(금요일)로 열고 옮겼다고 알린다', async () => {
            const result = await ready();
            await waitFor(() => expect(result.current.planDate).toBe('2026-08-14'));
            expect(result.current.planDateAutoMoved).toBe(true);
        });

        it('평일에 열면 오늘 그대로 두고 알리지 않는다', async () => {
            vi.setSystemTime(new Date(2026, 7, 14)); // 금요일
            const result = await ready();
            await waitFor(() => expect(result.current.planDate).toBe('2026-08-14'));
            expect(result.current.planDateAutoMoved).toBe(false);
        });

        it('기관 커스텀 휴일도 운영일 판정에 반영한다', async () => {
            vi.setSystemTime(new Date(2026, 7, 14)); // 금요일이지만 기관 휴일
            mockGetCustomHolidays.mockResolvedValue([{ id: 'h1', date: '2026-08-14', name: '기관 창립일' }]);
            const result = await ready();
            await waitFor(() => expect(result.current.planDate).toBe('2026-08-13')); // 목요일
            expect(result.current.planDateAutoMoved).toBe(true);
        });

        it('법정 공휴일도 운영일 판정에 반영한다', async () => {
            vi.setSystemTime(new Date(2026, 7, 14));
            mockFetchPublicHolidays.mockResolvedValue({ '2026-08-14': '임시공휴일' });
            const result = await ready();
            await waitFor(() => expect(result.current.planDate).toBe('2026-08-13'));
        });

        it('주말에도 운영하는 기관은 일요일이어도 옮기지 않는다', async () => {
            mockGetScheduleSettings.mockResolvedValue([
                { id: 's1', effectiveFrom: '2026-01', excludeWeekends: false, excludeHolidays: false },
            ]);
            const result = await ready();
            await waitFor(() => expect(result.current.planDate).toBe('2026-08-16'));
            expect(result.current.planDateAutoMoved).toBe(false);
        });

        it('설정 이력이 없으면 기관 문서의 주말 운영 설정(excludeWeekends:false)을 따른다', async () => {
            // 활동계획·활동기록 화면(resolveExclusionSettings)과 같은 폴백 — 이력 없음 → 기관 문서
            mockGetScheduleSettings.mockResolvedValue([]);
            mockGetOrganization.mockResolvedValue({ id: 'org1', name: '테스트 기관', excludeWeekends: false });
            const result = await ready();
            await waitFor(() => expect(result.current.isPlanDateNonOperating).toBe(false));
            expect(result.current.planDate).toBe('2026-08-16');
            expect(result.current.planDateAutoMoved).toBe(false);
        });

        it('휴일 정보를 못 가져오면 날짜를 옮기지 않는다 (불완전한 정보로 보정하지 않는다)', async () => {
            mockGetCustomHolidays.mockRejectedValue(new Error('network'));
            const result = await ready();
            expect(result.current.planDate).toBe('2026-08-16');
            expect(result.current.planDateAutoMoved).toBe(false);
        });

        it('사용자가 날짜를 직접 고르면 안내를 내리고 다시 끼어들지 않는다', async () => {
            const result = await ready();
            await waitFor(() => expect(result.current.planDateAutoMoved).toBe(true));

            act(() => { result.current.changePlanDate('2026-08-16'); });

            expect(result.current.planDate).toBe('2026-08-16');
            expect(result.current.planDateAutoMoved).toBe(false);
        });

        it("'오늘 보기'로 오늘로 돌아간다", async () => {
            const result = await ready();
            await waitFor(() => expect(result.current.planDate).toBe('2026-08-14'));

            act(() => { result.current.goToPlanToday(); });

            expect(result.current.planDate).toBe('2026-08-16');
            expect(result.current.planDateAutoMoved).toBe(false);
        });

        it('달을 바꾸면 그 달 기준으로 다시 고른다 (다음 달은 첫 운영일)', async () => {
            const result = await ready();
            await waitFor(() => expect(result.current.planDate).toBe('2026-08-14'));

            act(() => { result.current.nextMonth(); }); // 2026-09

            // 2026-09-01 은 화요일
            await waitFor(() => expect(result.current.planDate).toBe('2026-09-01'));
            // 다른 달을 보는 것은 설명할 일이 아니므로 안내하지 않는다
            expect(result.current.planDateAutoMoved).toBe(false);
        });

        it('A달에서 고른 날짜 → B달(자동) → A달 복귀 시 B달 날짜를 남기지 않는다', async () => {
            const result = await ready();
            await waitFor(() => expect(result.current.planDate).toBe('2026-08-14'));

            act(() => { result.current.changePlanDate('2026-08-10'); }); // 8월에서 직접 선택
            act(() => { result.current.nextMonth(); }); // 2026-09 — 자동 보정
            await waitFor(() => expect(result.current.planDate).toBe('2026-09-01'));

            act(() => { result.current.prevMonth(); }); // 다시 2026-08
            // 9월 날짜가 남으면 8월을 보면서 9월 계획을 읽고 저장하게 된다
            await waitFor(() => expect(result.current.planDate.slice(0, 7)).toBe('2026-08'));
            expect(result.current.planDate).toBe('2026-08-14');
        });

        it('연도를 넘기면 새 해 공휴일을 받기 전에는 지난해 목록으로 보정하지 않는다', async () => {
            vi.setSystemTime(new Date(2026, 11, 15)); // 2026-12-15 화요일
            let resolve2027: (v: Record<string, string>) => void = () => {};
            mockFetchPublicHolidays.mockImplementation((year: number) =>
                year === 2027
                    ? new Promise<Record<string, string>>(r => { resolve2027 = r; })
                    : Promise.resolve({}),
            );
            const result = await ready();
            await waitFor(() => expect(result.current.planDate).toBe('2026-12-15'));

            act(() => { result.current.nextMonth(); }); // 2027-01
            await waitFor(() => expect(result.current.loading).toBe(false));
            await waitFor(() => expect(mockFetchPublicHolidays).toHaveBeenCalledWith(2027));
            // 2027-01-01(금, 신정)은 아직 공휴일 목록에 없다 — 이때 보정하면 신정으로 연다
            expect(result.current.planDate).not.toBe('2027-01-01');

            await act(async () => { resolve2027({ '2027-01-01': '신정' }); });
            await waitFor(() => expect(result.current.planDate).toBe('2027-01-04')); // 월요일
        });

        it('보고 있는 날짜가 운영일이 아니면 그 사실을 알린다 (직접 이동 포함)', async () => {
            const result = await ready();
            await waitFor(() => expect(result.current.isPlanDateNonOperating).toBe(false));

            act(() => { result.current.changePlanDate('2026-08-16'); }); // 일요일로 직접 이동

            await waitFor(() => expect(result.current.isPlanDateNonOperating).toBe(true));
        });
    });

    /**
     * 반 관리 모달의 '저장'은 예전에 로컬 상태만 바꿨다. 반을 추가하기만 하면 매칭이
     * 하나도 안 바뀌어 isDirty 가 false 로 남았고, 화면은 "저장할 것 없음"으로 보이는데
     * 실제로는 미저장이라 이탈 시 조용히 사라졌다. 이제 그 자리에서 커밋한다.
     */
    describe('반 관리 저장 (handleSaveGroups) — 그 자리에서 커밋', () => {
        beforeEach(() => {
            mockGetClassMatchings.mockResolvedValue([]);
            mockSaveClassMatchingsAndGroups.mockResolvedValue(undefined);
        });

        it('반을 추가만 해도 서버에 즉시 저장된다 (상단 저장 버튼을 누르지 않아도)', async () => {
            const { result } = renderHook(() => useClassMatchingManager());
            await waitFor(() => expect(result.current.loading).toBe(false));

            act(() => { result.current.setLocalGroups(['A반', 'B반', 'C반']); });
            await act(async () => { await result.current.handleSaveGroups(); });

            expect(mockSaveClassMatchingsAndGroups).toHaveBeenCalledTimes(1);
            // 4번째 인자 = 저장할 반 목록
            expect(mockSaveClassMatchingsAndGroups.mock.calls[0][3]).toEqual(['A반', 'B반', 'C반']);
            expect(result.current.isGroupManagerOpen).toBe(false);
        });

        it('반을 지우면 그 반 소속 매칭도 같은 저장에 미배정 상태로 포함된다 (고아 참조 방지)', async () => {
            mockGetClassMatchings.mockReset();
            mockGetClassMatchings.mockResolvedValue([
                { id: 'c1', beneficiaryId: 'b1', group: 'A반', staffId: 's1', staffIds: ['s1'], organizationId: 'org1', yearMonth: '2023-05' },
            ]);

            const { result } = renderHook(() => useClassMatchingManager());
            await waitFor(() => expect(result.current.loading).toBe(false));

            act(() => { result.current.setLocalGroups(['B반']); }); // A반 삭제
            await act(async () => { await result.current.handleSaveGroups(); });

            const savedGroups = mockSaveClassMatchingsAndGroups.mock.calls[0][3];
            const savedMatchings = mockSaveClassMatchingsAndGroups.mock.calls[0][1];
            expect(savedGroups).toEqual(['B반']);
            // 기관 문서에 없는 'A반'을 가리키는 매칭이 남으면 안 된다
            expect(savedMatchings.every((m: { group: string }) => m.group !== 'A반')).toBe(true);
            expect(savedMatchings.find((m: { beneficiaryId: string }) => m.beneficiaryId === 'b1'))
                .toMatchObject({ group: '', staffId: '', staffIds: [] });
        });

        it('빈 문자열 반은 걸러서 저장한다', async () => {
            const { result } = renderHook(() => useClassMatchingManager());
            await waitFor(() => expect(result.current.loading).toBe(false));

            act(() => { result.current.setLocalGroups(['A반', '  ', '']); });
            await act(async () => { await result.current.handleSaveGroups(); });

            expect(mockSaveClassMatchingsAndGroups.mock.calls[0][3]).toEqual(['A반']);
        });

        it('저장에 실패하면 모달을 닫지 않고 오류를 알린다 (재시도 가능)', async () => {
            mockSaveClassMatchingsAndGroups.mockRejectedValueOnce(new Error('write failed'));

            const { result } = renderHook(() => useClassMatchingManager());
            await waitFor(() => expect(result.current.loading).toBe(false));

            act(() => { result.current.setIsGroupManagerOpen(true); });
            act(() => { result.current.setLocalGroups(['A반', 'C반']); });
            await act(async () => { await result.current.handleSaveGroups(); });

            expect(result.current.isGroupManagerOpen).toBe(true);
            expect(mockToastError).toHaveBeenCalled();
            expect(result.current.saving).toBe(false);
        });
    });

    /**
     * 화면은 미배정 칸을 채우려고 모든 활성 이용자에 대해 빈 행(temp-)을 만든다.
     * 그걸 그대로 저장하면 배정 정보가 하나도 없는 문서가 이용자 수만큼 매달 쌓이고,
     * 다음 달 화면이 전월 매칭을 이월하므로 한 번 쌓이면 계속 복제된다.
     */
    describe('빈 매칭은 저장하지 않는다', () => {
        beforeEach(() => {
            mockGetClassMatchings.mockResolvedValue([]);
            mockSaveClassMatchingsAndGroups.mockResolvedValue(undefined);
        });

        it('아무도 배정하지 않은 채 저장하면 매칭 문서를 만들지 않는다', async () => {
            const { result } = renderHook(() => useClassMatchingManager());
            await waitFor(() => expect(result.current.loading).toBe(false));
            // 화면에는 b1·b2 의 빈 행이 있다 (미배정 목록용)
            expect(result.current.matchings).toHaveLength(2);
            expect(result.current.unassigned).toHaveLength(2);

            await act(async () => { await result.current.handleSaveAll(); });

            expect(mockSaveClassMatchingsAndGroups.mock.calls[0][1]).toEqual([]);
        });

        it('배정한 이용자만 저장하고 나머지 빈 행은 남기지 않는다', async () => {
            const { result } = renderHook(() => useClassMatchingManager());
            await waitFor(() => expect(result.current.loading).toBe(false));

            act(() => { result.current.assignToGroup('b1', 'A반'); });
            await act(async () => { await result.current.handleSaveAll(); });

            const saved = mockSaveClassMatchingsAndGroups.mock.calls[0][1];
            expect(saved).toHaveLength(1);
            expect(saved[0]).toMatchObject({ beneficiaryId: 'b1', group: 'A반' });
        });

        it('이미 저장돼 있던 문서는 배정을 해제해도 계속 저장한다 (해제가 서버에 반영돼야 한다)', async () => {
            mockGetClassMatchings.mockReset();
            mockGetClassMatchings.mockResolvedValue([
                { id: 'existing1', beneficiaryId: 'b1', group: 'A반', staffId: 's1', staffIds: ['s1'], organizationId: 'org1', yearMonth: '2023-05' },
            ]);

            const { result } = renderHook(() => useClassMatchingManager());
            await waitFor(() => expect(result.current.loading).toBe(false));

            act(() => { result.current.removeFromGroup('b1'); });
            await act(async () => { await result.current.handleSaveAll(); });

            const saved = mockSaveClassMatchingsAndGroups.mock.calls[0][1];
            const b1 = saved.find((m: { beneficiaryId: string }) => m.beneficiaryId === 'b1');
            expect(b1).toBeDefined();               // 기존 문서는 빈 상태로라도 저장한다
            expect(b1).toMatchObject({ id: 'existing1', group: '' });
        });

        it('전월에서 이월된 빈 행도 저장하지 않는다 (이월 복제 차단)', async () => {
            mockGetClassMatchings.mockReset();
            mockGetClassMatchings
                .mockResolvedValueOnce([])          // 이번 달: 없음
                .mockResolvedValueOnce([            // 전월: 내용 없는 잔재
                    { id: 'prevEmpty', beneficiaryId: 'b1', group: '', staffId: '', staffIds: [], organizationId: 'org1', yearMonth: '2023-04' },
                ]);

            const { result } = renderHook(() => useClassMatchingManager());
            await waitFor(() => expect(result.current.loading).toBe(false));

            await act(async () => { await result.current.handleSaveAll(); });

            expect(mockSaveClassMatchingsAndGroups.mock.calls[0][1]).toEqual([]);
        });
    });

    /**
     * 이번 달 문서가 없으면 전월 매칭을 temp- 행으로 이월한다. 그 행을 미배정으로 돌리거나
     * 반을 지워 비운 뒤 저장할 때 빈 행이라고 버리면, 이번 달에는 아무것도 안 남아 다음
     * 조회에서 전월 배정이 다시 이월된다 — 해제가 조용히 되돌아간다.
     */
    describe('전월 이월 행의 배정 해제는 저장된다', () => {
        const prevAssigned = {
            id: 'prev1', beneficiaryId: 'b1', group: 'A반', staffId: 's1', staffIds: ['s1'],
            organizationId: 'org1', yearMonth: '2023-04',
        };

        beforeEach(() => {
            mockGetClassMatchings.mockReset();
            mockGetClassMatchings
                .mockResolvedValueOnce([])              // 이번 달: 없음
                .mockResolvedValueOnce([prevAssigned])  // 전월: b1 은 A반
                .mockResolvedValue([]);                 // 저장 후 재조회
            mockSaveClassMatchingsAndGroups.mockResolvedValue(undefined);
        });

        it('이월된 배정을 미배정으로 돌리고 저장하면 이번 달 빈 문서가 저장된다', async () => {
            const { result } = renderHook(() => useClassMatchingManager());
            await waitFor(() => expect(result.current.loading).toBe(false));
            expect(result.current.matchings.find(m => m.beneficiaryId === 'b1')?.group).toBe('A반');

            act(() => { result.current.removeFromGroup('b1'); });
            await act(async () => { await result.current.handleSaveAll(); });

            const saved = mockSaveClassMatchingsAndGroups.mock.calls[0][1];
            const b1 = saved.find((m: { beneficiaryId: string }) => m.beneficiaryId === 'b1');
            expect(b1).toBeDefined();
            // 전월 문서를 덮어쓰지 않고(id '' → 새 문서) 이번 달 문서로 저장한다
            expect(b1).toMatchObject({ id: '', group: '', staffId: '', staffIds: [], yearMonth: result.current.yearMonth });
            // 이월 원본이 없던 b2 의 빈 행은 여전히 저장하지 않는다
            expect(saved.some((m: { beneficiaryId: string }) => m.beneficiaryId === 'b2')).toBe(false);
        });

        it('이월된 배정의 반을 삭제하면 비워진 행이 반 목록과 함께 저장된다', async () => {
            const { result } = renderHook(() => useClassMatchingManager());
            await waitFor(() => expect(result.current.loading).toBe(false));

            act(() => { result.current.setLocalGroups(['B반']); }); // A반 삭제
            await act(async () => { await result.current.handleSaveGroups(); });

            const saved = mockSaveClassMatchingsAndGroups.mock.calls[0][1];
            expect(mockSaveClassMatchingsAndGroups.mock.calls[0][3]).toEqual(['B반']);
            const b1 = saved.find((m: { beneficiaryId: string }) => m.beneficiaryId === 'b1');
            expect(b1).toMatchObject({ id: '', group: '', staffId: '', staffIds: [] });
            expect(saved).toHaveLength(1);
        });

        it('전월 원본이 없는 새 빈 행은 여전히 저장하지 않는다', async () => {
            const { result } = renderHook(() => useClassMatchingManager());
            await waitFor(() => expect(result.current.loading).toBe(false));

            // 아무것도 바꾸지 않고 저장 → 이월된 b1(A반)만 저장, b2 빈 행은 제외
            await act(async () => { await result.current.handleSaveAll(); });

            const saved = mockSaveClassMatchingsAndGroups.mock.calls[0][1];
            expect(saved).toHaveLength(1);
            expect(saved[0]).toMatchObject({ beneficiaryId: 'b1', group: 'A반' });
        });
    });

    /**
     * monthlyActivities 는 화면 진입 시 1회만 읽는다. 당사자 수정 패널에서 계획틀을
     * 지정해도 다시 읽지 않으면, 반별 일정 입력 패널이 그 이용자를 계속 '계획틀 미지정'
     * 으로 보고 저장 시 조용히 건너뛴다.
     */
    describe('월별 활동정보 재조회 (refreshMonthlyActivities)', () => {
        it('저장 직후 다시 읽어 계획틀 지정이 화면에 반영된다', async () => {
            mockGetClassMatchings.mockResolvedValue([]);
            mockGetBeneficiaryMonthlyActivitiesByMonth.mockResolvedValue([]);

            const { result } = renderHook(() => useClassMatchingManager());
            await waitFor(() => expect(result.current.loading).toBe(false));
            expect(result.current.monthlyActivities).toEqual([]);

            // 패널에서 계획틀을 지정해 저장한 뒤의 서버 상태
            mockGetBeneficiaryMonthlyActivitiesByMonth.mockResolvedValue([
                { id: 'a1', beneficiaryId: 'b1', orgId: 'org1', yearMonth: '2023-05', dailyPlanTemplateId: 'tmpl-1' },
            ]);

            await act(async () => { await result.current.refreshMonthlyActivities(); });

            expect(result.current.monthlyActivities).toHaveLength(1);
            expect(result.current.monthlyActivities[0].dailyPlanTemplateId).toBe('tmpl-1');
        });

        it('재조회가 실패해도 기존 화면 상태를 망가뜨리지 않는다', async () => {
            mockGetClassMatchings.mockResolvedValue([]);
            mockGetBeneficiaryMonthlyActivitiesByMonth.mockResolvedValue([
                { id: 'a1', beneficiaryId: 'b1', orgId: 'org1', yearMonth: '2023-05', dailyPlanTemplateId: 'tmpl-1' },
            ]);

            const { result } = renderHook(() => useClassMatchingManager());
            await waitFor(() => expect(result.current.loading).toBe(false));

            mockGetBeneficiaryMonthlyActivitiesByMonth.mockRejectedValueOnce(new Error('network'));
            await act(async () => { await result.current.refreshMonthlyActivities(); });

            expect(result.current.monthlyActivities).toHaveLength(1);
        });
    });
});
