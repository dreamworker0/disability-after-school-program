import { describe, it, expect } from 'vitest';
import {
    getEffectiveScheduleSetting,
    getCurrentEffectiveSetting,
    isWorkingDay,
    getWorkingDaysInMonth,
    resolveExclusionSettings,
    resolveDefaultPlanDate,
} from '../../lib/utils/workingDayUtils';
import type { ScheduleSetting } from '../../types/scheduleSetting';

// ─────────────────────────────────────────────
// 공통 픽스처
// ─────────────────────────────────────────────

/** 주말·공휴일 제외 설정 (기본값) */
const weekdayOnly: ScheduleSetting = {
    id: 's1',
    effectiveFrom: '2024-01',
    excludeWeekends: true,
    excludeHolidays: true,
};

/** 주말·공휴일 포함 설정 */
const allDays: ScheduleSetting = {
    id: 's2',
    effectiveFrom: '2025-01',
    excludeWeekends: false,
    excludeHolidays: false,
};

/** 주말만 포함, 공휴일 제외 설정 */
const weekendAllowed: ScheduleSetting = {
    id: 's3',
    effectiveFrom: '2024-06',
    excludeWeekends: false,
    excludeHolidays: true,
};

// ─────────────────────────────────────────────
// getEffectiveScheduleSetting
// ─────────────────────────────────────────────

describe('getEffectiveScheduleSetting', () => {
    it('이력이 없으면 null을 반환한다', () => {
        expect(getEffectiveScheduleSetting([], '2025-03')).toBeNull();
    });

    it('targetYearMonth보다 이른 이력만 있어도 null을 반환한다', () => {
        const result = getEffectiveScheduleSetting([weekdayOnly], '2023-12');
        expect(result).toBeNull();
    });

    it('정확히 같은 달(effectiveFrom === targetYearMonth)에 적용된다', () => {
        const result = getEffectiveScheduleSetting([weekdayOnly], '2024-01');
        expect(result?.id).toBe('s1');
    });

    it('이력이 여러 개일 때 가장 최신 설정이 선택된다', () => {
        // weekdayOnly: 2024-01, allDays: 2025-01 → 2025-03 조회 시 allDays
        const result = getEffectiveScheduleSetting([weekdayOnly, allDays], '2025-03');
        expect(result?.id).toBe('s2');
    });

    it('정확히 경계에 있는 달은 이전 설정이 선택된다', () => {
        // weekdayOnly: 2024-01, weekendAllowed: 2024-06 → 2024-05 조회 시 weekdayOnly
        const result = getEffectiveScheduleSetting([weekdayOnly, weekendAllowed], '2024-05');
        expect(result?.id).toBe('s1');
    });

    it('입력 배열 순서(오름차순/내림차순)에 무관하게 동일한 결과를 반환한다', () => {
        const asc = getEffectiveScheduleSetting([weekdayOnly, weekendAllowed, allDays], '2025-06');
        const desc = getEffectiveScheduleSetting([allDays, weekendAllowed, weekdayOnly], '2025-06');
        expect(asc?.id).toBe(desc?.id);
    });
});

// ─────────────────────────────────────────────
// getCurrentEffectiveSetting
// ─────────────────────────────────────────────

describe('getCurrentEffectiveSetting', () => {
    it('이력이 없으면 null을 반환한다', () => {
        expect(getCurrentEffectiveSetting([])).toBeNull();
    });

    it('현재 달에 적용 가능한 설정이 있으면 반환한다', () => {
        // 1900-01부터 적용되는 설정은 언제 실행해도 항상 해당
        const always: ScheduleSetting = { id: 'always', effectiveFrom: '1900-01', excludeWeekends: true, excludeHolidays: true };
        const result = getCurrentEffectiveSetting([always]);
        expect(result?.id).toBe('always');
    });
});

// ─────────────────────────────────────────────
// resolveExclusionSettings
// ─────────────────────────────────────────────

describe('resolveExclusionSettings', () => {
    it('이력도 기관 문서 값도 없으면 둘 다 제외(기본값)한다', () => {
        expect(resolveExclusionSettings([], '2025-03')).toEqual({
            excludeWeekends: true,
            excludeHolidays: true,
        });
    });

    it('이력이 없으면 기관 문서의 레거시 값을 폴백으로 쓴다', () => {
        expect(resolveExclusionSettings([], '2025-03', { excludeWeekends: false, excludeHolidays: false }))
            .toEqual({ excludeWeekends: false, excludeHolidays: false });
    });

    it('이력이 있으면 기관 문서 값보다 이력이 우선한다', () => {
        // 기관 문서는 주말 제외(레거시 기본값)지만, 설정 이력이 주말 포함이면 이력을 따른다.
        expect(resolveExclusionSettings([allDays], '2025-03', { excludeWeekends: true, excludeHolidays: true }))
            .toEqual({ excludeWeekends: false, excludeHolidays: false });
    });

    it('적용 시작 월 이전의 달에는 이력이 적용되지 않는다', () => {
        // allDays 는 2025-01 부터 — 2024-12 는 이력 대상이 아니므로 폴백/기본값이 쓰인다.
        expect(resolveExclusionSettings([allDays], '2024-12'))
            .toEqual({ excludeWeekends: true, excludeHolidays: true });
    });

    it('달에 따라 적용되는 이력이 달라진다', () => {
        const history = [weekdayOnly, weekendAllowed, allDays];
        expect(resolveExclusionSettings(history, '2024-03').excludeWeekends).toBe(true);  // weekdayOnly
        expect(resolveExclusionSettings(history, '2024-07').excludeWeekends).toBe(false); // weekendAllowed
        expect(resolveExclusionSettings(history, '2024-07').excludeHolidays).toBe(true);
        expect(resolveExclusionSettings(history, '2025-06').excludeHolidays).toBe(false); // allDays
    });

    it('effectiveFrom 이 빈 문자열인 항목은 무시한다', () => {
        const broken: ScheduleSetting = { id: 'broken', effectiveFrom: '', excludeWeekends: false, excludeHolidays: false };
        expect(resolveExclusionSettings([broken], '2025-03'))
            .toEqual({ excludeWeekends: true, excludeHolidays: true });
    });
});

// ─────────────────────────────────────────────
// isWorkingDay
// ─────────────────────────────────────────────

describe('isWorkingDay', () => {
    // 2025-02-01 = 토요일, 2025-02-02 = 일요일, 2025-02-03 = 월요일
    const SAT = '2025-02-01';
    const SUN = '2025-02-02';
    const MON = '2025-02-03';
    const WED = '2025-01-01'; // 2025-01-01 = 수요일 (공휴일: 신정)

    describe('주말 제외 설정 (excludeWeekends: true)', () => {
        it('토요일은 false를 반환한다', () => {
            expect(isWorkingDay(SAT, [weekdayOnly], [], [])).toBe(false);
        });

        it('일요일은 false를 반환한다', () => {
            expect(isWorkingDay(SUN, [weekdayOnly], [], [])).toBe(false);
        });

        it('월요일은 true를 반환한다', () => {
            expect(isWorkingDay(MON, [weekdayOnly], [], [])).toBe(true);
        });
    });

    describe('주말 포함 설정 (excludeWeekends: false)', () => {
        it('토요일도 true를 반환한다', () => {
            expect(isWorkingDay(SAT, [allDays], [], [])).toBe(true);
        });

        it('일요일도 true를 반환한다', () => {
            expect(isWorkingDay(SUN, [allDays], [], [])).toBe(true);
        });
    });

    describe('커스텀 휴일 처리', () => {
        it('커스텀 휴일은 excludeWeekends 설정과 무관하게 항상 false를 반환한다', () => {
            // allDays 설정(주말 포함)이더라도 커스텀 휴일이면 false
            expect(isWorkingDay(MON, [allDays], [MON], [])).toBe(false);
        });

        it('커스텀 휴일 목록에 없는 날은 영향받지 않는다', () => {
            expect(isWorkingDay(MON, [allDays], ['2025-12-31'], [])).toBe(true);
        });
    });

    describe('법정 공휴일 처리', () => {
        it('excludeHolidays: true이고 공휴일이면 false를 반환한다', () => {
            expect(isWorkingDay(WED, [weekdayOnly], [], [WED])).toBe(false);
        });

        it('excludeHolidays: false이면 공휴일이어도 true를 반환한다 (주말 아닐 때)', () => {
            expect(isWorkingDay(WED, [allDays], [], [WED])).toBe(true);
        });
    });

    describe('이력 없는 경우 기본값 동작', () => {
        it('이력이 없으면 기본값(주말·공휴일 제외)으로 처리된다', () => {
            expect(isWorkingDay(SAT, [], [], [])).toBe(false); // 토요일
            expect(isWorkingDay(MON, [], [], [])).toBe(true);  // 월요일
        });

        it('이력이 없으면 기관 문서 폴백(orgFallback)을 따른다 — resolveExclusionSettings 와 같은 우선순위', () => {
            expect(isWorkingDay(SAT, [], [], [], { excludeWeekends: false })).toBe(true);
            expect(isWorkingDay(WED, [], [], [WED], { excludeHolidays: false })).toBe(true);
        });

        it('이력이 있으면 기관 문서 폴백보다 이력이 우선한다', () => {
            expect(isWorkingDay(SAT, [weekdayOnly], [], [], { excludeWeekends: false })).toBe(false);
        });
    });
});

// ─────────────────────────────────────────────
// getWorkingDaysInMonth
// ─────────────────────────────────────────────

describe('getWorkingDaysInMonth', () => {
    describe('2025년 2월 (28일 / 윤년 아님)', () => {
        it('주말 제외 설정: 반환 배열이 28일을 초과하지 않는다', () => {
            const days = getWorkingDaysInMonth('2025-02', [weekdayOnly], [], []);
            expect(days.length).toBeLessThanOrEqual(28);
        });

        it('주말 제외 설정: 반환 날짜가 모두 "2025-02-"로 시작한다', () => {
            const days = getWorkingDaysInMonth('2025-02', [weekdayOnly], [], []);
            expect(days.every(d => d.startsWith('2025-02-'))).toBe(true);
        });

        it('주말 제외 설정: 토·일이 포함되지 않는다', () => {
            const days = getWorkingDaysInMonth('2025-02', [weekdayOnly], [], []);
            const hasWeekend = days.some(d => {
                const day = new Date(d).getDay();
                return day === 0 || day === 6;
            });
            expect(hasWeekend).toBe(false);
        });

        it('주말 포함 설정: 정확히 28일을 반환한다', () => {
            const days = getWorkingDaysInMonth('2025-02', [allDays], [], []);
            expect(days.length).toBe(28);
        });
    });

    describe('2024년 2월 (29일 / 윤년)', () => {
        it('주말 포함 설정: 정확히 29일을 반환한다', () => {
            const leapAllDays: ScheduleSetting = { id: 'leap', effectiveFrom: '2024-01', excludeWeekends: false, excludeHolidays: false };
            const days = getWorkingDaysInMonth('2024-02', [leapAllDays], [], []);
            expect(days.length).toBe(29);
        });
    });

    describe('커스텀 휴일 제외', () => {
        it('커스텀 휴일이 있으면 그 날을 제외한 목록을 반환한다', () => {
            // 2025-02-03(월요일)을 커스텀 휴일로 지정
            const customHoliday = '2025-02-03';
            const days = getWorkingDaysInMonth('2025-02', [weekdayOnly], [customHoliday], []);
            expect(days).not.toContain(customHoliday);
        });
    });

    describe('반환 배열 형식', () => {
        it('반환 날짜는 "YYYY-MM-DD" 형식이다', () => {
            const days = getWorkingDaysInMonth('2025-03', [weekdayOnly], [], []);
            const isValidFormat = days.every(d => /^\d{4}-\d{2}-\d{2}$/.test(d));
            expect(isValidFormat).toBe(true);
        });

        it('반환 날짜는 오름차순으로 정렬되어 있다', () => {
            const days = getWorkingDaysInMonth('2025-03', [weekdayOnly], [], []);
            const sorted = [...days].sort();
            expect(days).toEqual(sorted);
        });
    });
});

// ─────────────────────────────────────────────
// resolveDefaultPlanDate — 화면을 열 때의 기본 날짜
//
// 무조건 오늘로 열면 그 기관이 운영하지 않는 날에는 배정도 계획도 없는 빈 화면이
// 뜨고, 왜 비었는지 알 수 없다. 그 달 안에서 가장 자연스러운 운영일을 고른다.
// ─────────────────────────────────────────────

/** 주말(토·일)만 쉬는 기관 */
const weekendsOff = (dateStr: string) => {
    const day = new Date(`${dateStr}T00:00:00`).getDay();
    return day !== 0 && day !== 6;
};
/** 주말 + 지정한 날짜들을 쉬는 기관 */
const weekendsAndHolidaysOff = (holidays: string[]) => (dateStr: string) =>
    weekendsOff(dateStr) && !holidays.includes(dateStr);

describe('resolveDefaultPlanDate', () => {
    describe('이번 달 — 가장 최근 운영일', () => {
        it('오늘이 운영일이면 오늘을 그대로 연다', () => {
            // 2026-08-14 (금)
            expect(resolveDefaultPlanDate('2026-08', '2026-08-14', weekendsOff)).toBe('2026-08-14');
        });

        it('오늘이 토요일이면 직전 금요일을 연다', () => {
            expect(resolveDefaultPlanDate('2026-08', '2026-08-15', weekendsOff)).toBe('2026-08-14');
        });

        it('오늘이 일요일이면 직전 금요일을 연다', () => {
            expect(resolveDefaultPlanDate('2026-08', '2026-08-16', weekendsOff)).toBe('2026-08-14');
        });

        it('공휴일이면 주말이 아니어도 직전 운영일을 연다', () => {
            // 2026-08-17(월)이 공휴일 → 직전 금요일 08-14
            const isOperating = weekendsAndHolidaysOff(['2026-08-17']);
            expect(resolveDefaultPlanDate('2026-08', '2026-08-17', isOperating)).toBe('2026-08-14');
        });

        it('연휴면 휴일을 건너뛰고 그 앞 운영일까지 거슬러 간다', () => {
            // 08-13(목)·08-14(금) 휴일 + 주말 → 08-12(수)
            const isOperating = weekendsAndHolidaysOff(['2026-08-13', '2026-08-14']);
            expect(resolveDefaultPlanDate('2026-08', '2026-08-16', isOperating)).toBe('2026-08-12');
        });

        it('달 초라 앞에 운영일이 없으면 오늘 이후에서 찾는다', () => {
            // 2026-08-01(토)·02(일) → 뒤로 나아가 08-03(월)
            expect(resolveDefaultPlanDate('2026-08', '2026-08-01', weekendsOff)).toBe('2026-08-03');
        });
    });

    describe('다른 달', () => {
        it('지난 달은 그 달의 마지막 운영일을 연다', () => {
            // 2026-07-31 은 금요일 → 그대로
            expect(resolveDefaultPlanDate('2026-07', '2026-08-16', weekendsOff)).toBe('2026-07-31');
        });

        it('지난 달 말일이 주말이면 그 앞 운영일을 연다', () => {
            // 2026-05-31 은 일요일 → 05-29(금)
            expect(resolveDefaultPlanDate('2026-05', '2026-08-16', weekendsOff)).toBe('2026-05-29');
        });

        it('다음 달은 그 달의 첫 운영일을 연다', () => {
            // 2026-09-01 은 화요일
            expect(resolveDefaultPlanDate('2026-09', '2026-08-16', weekendsOff)).toBe('2026-09-01');
        });

        it('다음 달 1일이 주말이면 그 뒤 첫 운영일을 연다', () => {
            // 2026-11-01 은 일요일 → 11-02(월)
            expect(resolveDefaultPlanDate('2026-11', '2026-08-16', weekendsOff)).toBe('2026-11-02');
        });
    });

    describe('경계', () => {
        it('운영일이 하나도 없는 달이어도 그 달 안의 날짜를 돌려준다 (빈 값 금지)', () => {
            const neverOperating = () => false;
            expect(resolveDefaultPlanDate('2026-09', '2026-08-16', neverOperating)).toBe('2026-09-01');
            expect(resolveDefaultPlanDate('2026-07', '2026-08-16', neverOperating)).toBe('2026-07-31');
            // 이번 달이면 오늘로 남는다
            expect(resolveDefaultPlanDate('2026-08', '2026-08-16', neverOperating)).toBe('2026-08-16');
        });

        it('말일 수를 달마다 정확히 센다 (윤년 2월 포함)', () => {
            const always = () => true;
            expect(resolveDefaultPlanDate('2024-02', '2026-08-16', always)).toBe('2024-02-29'); // 윤년
            expect(resolveDefaultPlanDate('2026-02', '2026-08-16', always)).toBe('2026-02-28');
            expect(resolveDefaultPlanDate('2026-04', '2026-08-16', always)).toBe('2026-04-30');
        });

        it('항상 그 달 안의 "YYYY-MM-DD" 를 돌려준다', () => {
            for (const ym of ['2026-01', '2026-02', '2026-07', '2026-08', '2026-12']) {
                const got = resolveDefaultPlanDate(ym, '2026-08-16', weekendsOff);
                expect(got).toMatch(/^\d{4}-\d{2}-\d{2}$/);
                expect(got.slice(0, 7)).toBe(ym);
            }
        });

        it('주말에도 운영하는 기관은 오늘이 토·일이어도 옮기지 않는다', () => {
            const always = () => true;
            expect(resolveDefaultPlanDate('2026-08', '2026-08-16', always)).toBe('2026-08-16');
        });
    });
});
