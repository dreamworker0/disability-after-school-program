import { describe, it, expect } from 'vitest';
import {
    toLocalYmd,
    monthlyRecordRowToCells,
    buildActivityRecordTemplateRows,
    cityRecordDayToCells,
    type ExcelMonthlyActivityRecordRow,
    type ExcelCityRecordRow,
} from '../../lib/excel/activityRecord';
import type { CitySplitSlot } from '../../hooks/monthlyActivityReport/utils';

describe('toLocalYmd', () => {
    it('로컬 날짜를 YYYY-MM-DD 로 0 패딩해 반환한다', () => {
        // 로컬 자정 기준. 월·일 모두 0 패딩되는지 확인.
        expect(toLocalYmd(new Date(2026, 0, 5))).toBe('2026-01-05'); // 1월 5일
        expect(toLocalYmd(new Date(2026, 11, 31))).toBe('2026-12-31');
    });

    it('시각이 있어도 로컬 날짜(연월일)만 반영한다', () => {
        // 하루 중 어떤 시각이든 같은 로컬 날짜를 돌려줘야 한다(타임존 오프셋 보정).
        expect(toLocalYmd(new Date(2026, 2, 9, 23, 59))).toBe('2026-03-09');
        expect(toLocalYmd(new Date(2026, 2, 9, 0, 0))).toBe('2026-03-09');
    });
});

describe('monthlyRecordRowToCells', () => {
    const baseRow = (): ExcelMonthlyActivityRecordRow => ({
        date: new Date(2026, 0, 2),
        dayStr: '01-02',
        dayOfWeek: '금',
        provider: '김복지',
        planText: '미술',
        recordText: '미술 진행',
        noteText: '컨디션 양호',
        dailyInternal: 1,
        dailyExternal: 2,
        dailyCoop: 0,
        dailyTrans: 0.5,
    });

    it('필드를 정해진 열 순서대로 셀 배열로 변환한다', () => {
        expect(monthlyRecordRowToCells(baseRow())).toEqual([
            '01-02', '금', '김복지', '미술', '미술 진행', '컨디션 양호', 1, 2, 0, 0.5,
        ]);
    });

    it('계획/기록/특이사항의 줄바꿈(\\n)을 " / " 로 치환한다', () => {
        const r = baseRow();
        r.planText = 'A\nB\nC';
        r.recordText = 'X\nY';
        r.noteText = '주의\n사항';
        const cells = monthlyRecordRowToCells(r);
        expect(cells[3]).toBe('A / B / C');
        expect(cells[4]).toBe('X / Y');
        expect(cells[5]).toBe('주의 / 사항');
    });

    it('숫자 합계 필드는 가공 없이 그대로 보존한다(0 포함)', () => {
        const r = baseRow();
        r.dailyInternal = 0;
        r.dailyExternal = 0;
        r.dailyCoop = 0;
        r.dailyTrans = 0;
        const cells = monthlyRecordRowToCells(r);
        expect(cells.slice(6)).toEqual([0, 0, 0, 0]);
    });
});

describe('cityRecordDayToCells', () => {
    const slot = (over: Partial<CitySplitSlot>): CitySplitSlot => ({
        date: '2026-06-26',
        fund: '국',
        category: '내부',
        startTime: '10:00',
        endTime: '11:30',
        program: 'e스포츠',
        hours: 1.5,
        ...over,
    });
    const baseRow = (over: Partial<ExcelCityRecordRow> = {}): ExcelCityRecordRow => ({
        dayStr: '26',
        dayOfWeek: '금',
        provider: '손혜진',
        noteText: '',
        planSlots: [slot({})],
        recordSlots: [slot({})],
        ...over,
    });

    it('슬롯 1개 하루는 19열 1행으로 변환한다', () => {
        const cells = cityRecordDayToCells(baseRow());
        expect(cells).toHaveLength(1);
        expect(cells[0]).toHaveLength(19);
        expect(cells[0]).toEqual([
            '26', '금', '손혜진',
            '국', '내부', '10:00', '11:30', 'e스포츠',
            '국', '내부', '10:00', '11:30', 'e스포츠',
            '', 1.5, 0, 0, 0, 1.5,
        ]);
    });

    it('카테고리에 해당하는 시간 칸에만 값이 들어간다 (송영)', () => {
        const s = slot({ category: '송영', hours: 0.5, program: '오전송영' });
        const cells = cityRecordDayToCells(baseRow({ planSlots: [s], recordSlots: [s] }));
        // col14~17 = 내부/외부/협력/송영, col18 = 합계
        expect(cells[0].slice(14)).toEqual([0, 0, 0, 0.5, 0.5]);
    });

    it('하루 여러 슬롯: 날짜/요일/제공자/특이사항/합계는 첫 행에만, 합계는 그날 기록시간 합', () => {
        const a = slot({ category: '내부', hours: 1.5, program: '음악활동' });
        const b = slot({ category: '송영', hours: 0.5, program: '오후송영' });
        const cells = cityRecordDayToCells(baseRow({ noteText: '컨디션 양호', planSlots: [a, b], recordSlots: [a, b] }));
        expect(cells).toHaveLength(2);
        // 첫 행: 날짜/요일/제공자/특이사항 채움, 합계 = 1.5 + 0.5 = 2.0
        expect(cells[0][0]).toBe('26');
        expect(cells[0][13]).toBe('컨디션 양호');
        expect(cells[0][18]).toBe(2);
        // 둘째 행: 날짜/요일/제공자/특이사항/합계 모두 빈칸
        expect(cells[1][0]).toBe('');
        expect(cells[1][1]).toBe('');
        expect(cells[1][2]).toBe('');
        expect(cells[1][13]).toBe('');
        expect(cells[1][18]).toBe('');
        // 각 행의 카테고리 시간
        expect(cells[0].slice(14, 18)).toEqual([1.5, 0, 0, 0]);
        expect(cells[1].slice(14, 18)).toEqual([0, 0, 0, 0.5]);
    });

    it('계획·기록 슬롯 수가 다르면 max 만큼 행을 만들고 없는 쪽은 빈칸이다', () => {
        const p1 = slot({ program: '계획A' });
        const p2 = slot({ program: '계획B' });
        const r1 = slot({ program: '기록A' });
        const cells = cityRecordDayToCells(baseRow({ planSlots: [p1, p2], recordSlots: [r1] }));
        expect(cells).toHaveLength(2);
        // 둘째 행: 계획 프로그램 존재, 기록 슬롯 없음 → 기록 5칸 빈칸, 카테고리 시간 0
        expect(cells[1][7]).toBe('계획B');   // 계획-프로그램
        expect(cells[1][12]).toBe('');       // 기록-프로그램
        expect(cells[1].slice(14, 18)).toEqual([0, 0, 0, 0]);
    });
});

describe('buildActivityRecordTemplateRows', () => {
    const slots = ['오전', '오후1'];

    it('기간 또는 이용자가 없으면 빈 배열을 반환한다', () => {
        expect(buildActivityRecordTemplateRows({ beneficiaries: ['홍길동'], timeSlots: slots })).toEqual([]);
        expect(
            buildActivityRecordTemplateRows({
                beneficiaries: [],
                timeSlots: slots,
                startDate: new Date(2026, 0, 1),
                endDate: new Date(2026, 0, 1),
            }),
        ).toEqual([]);
    });

    it('이용자 × 날짜 × 시간대 만큼 행을 생성한다', () => {
        // 이용자 2명 × 날짜 2일 × 시간대 2개 = 8행
        const rows = buildActivityRecordTemplateRows({
            beneficiaries: ['홍길동', '김철수'],
            timeSlots: slots,
            startDate: new Date(2026, 0, 1), // 목
            endDate: new Date(2026, 0, 2), // 금
        });
        expect(rows).toHaveLength(8);
    });

    it('각 행은 날짜(요일)/이용자/시간대/상태(완료)만 채우고 나머지는 빈 문자열이다', () => {
        const rows = buildActivityRecordTemplateRows({
            beneficiaries: ['홍길동'],
            timeSlots: ['오전'],
            startDate: new Date(2026, 0, 2), // 금
            endDate: new Date(2026, 0, 2),
        });
        expect(rows).toHaveLength(1);
        expect(rows[0]).toEqual(['2026-01-02 (금)', '홍길동', '오전', '', '', '', '완료', '', '']);
    });

    it('excludeWeekends=true 면 토·일을 건너뛴다', () => {
        // 2026-01-03(토), 01-04(일), 01-05(월). 주말 제외 시 월요일만 남음.
        const rows = buildActivityRecordTemplateRows({
            beneficiaries: ['홍길동'],
            timeSlots: ['오전'],
            startDate: new Date(2026, 0, 3), // 토
            endDate: new Date(2026, 0, 5), // 월
            excludeWeekends: true,
        });
        expect(rows.map(r => r[0])).toEqual(['2026-01-05 (월)']);
    });

    it('excludeHolidays=true 면 holidays 맵의 날짜를 건너뛴다', () => {
        const rows = buildActivityRecordTemplateRows({
            beneficiaries: ['홍길동'],
            timeSlots: ['오전'],
            startDate: new Date(2026, 0, 1), // 목
            endDate: new Date(2026, 0, 2), // 금
            excludeHolidays: true,
            holidays: { '2026-01-01': '신정' },
        });
        // 01-01 은 공휴일로 제외, 01-02 만 남는다.
        expect(rows.map(r => r[0])).toEqual(['2026-01-02 (금)']);
    });

    it('주말 제외가 꺼져 있으면 holidays 가 있어도 모든 날을 포함한다', () => {
        const rows = buildActivityRecordTemplateRows({
            beneficiaries: ['홍길동'],
            timeSlots: ['오전'],
            startDate: new Date(2026, 0, 1),
            endDate: new Date(2026, 0, 2),
            holidays: { '2026-01-01': '신정' }, // excludeHolidays 미지정 → 무시
        });
        expect(rows).toHaveLength(2);
    });

    it('모든 날이 제외되면 빈 배열을 반환한다', () => {
        // 토~일 구간을 주말 제외 → 0행
        const rows = buildActivityRecordTemplateRows({
            beneficiaries: ['홍길동'],
            timeSlots: ['오전'],
            startDate: new Date(2026, 0, 3), // 토
            endDate: new Date(2026, 0, 4), // 일
            excludeWeekends: true,
        });
        expect(rows).toEqual([]);
    });

    describe('resolveSlots (이용자·날짜별 슬롯 결정)', () => {
        it('resolveSlots 가 준 슬롯·프로그램으로 행을 생성한다', () => {
            const rows = buildActivityRecordTemplateRows({
                beneficiaries: ['홍길동'],
                timeSlots: slots,
                startDate: new Date(2026, 0, 2), // 금
                endDate: new Date(2026, 0, 2),
                resolveSlots: () => [
                    { slot: '오전', program: '미술교실' },
                    { slot: '점심' },
                ],
            });
            expect(rows).toEqual([
                ['2026-01-02 (금)', '홍길동', '오전', '미술교실', '', '', '완료', '', ''],
                ['2026-01-02 (금)', '홍길동', '점심', '', '', '', '완료', '', ''],
            ]);
        });

        it('빈 배열을 반환한 날은 행을 생성하지 않는다', () => {
            const rows = buildActivityRecordTemplateRows({
                beneficiaries: ['홍길동'],
                timeSlots: slots,
                startDate: new Date(2026, 0, 1),
                endDate: new Date(2026, 0, 2),
                resolveSlots: (_i, date) => (date === '2026-01-01' ? [] : [{ slot: '오전' }]),
            });
            expect(rows.map(r => r[0])).toEqual(['2026-01-02 (금)']);
        });

        it('null 을 반환하면 기본 timeSlots 전체로 폴백한다', () => {
            const rows = buildActivityRecordTemplateRows({
                beneficiaries: ['홍길동'],
                timeSlots: slots, // ['오전', '오후1']
                startDate: new Date(2026, 0, 2),
                endDate: new Date(2026, 0, 2),
                resolveSlots: () => null,
            });
            expect(rows.map(r => r[2])).toEqual(['오전', '오후1']);
        });

        it('이용자 인덱스와 날짜를 정확히 전달한다', () => {
            const calls: [number, string][] = [];
            buildActivityRecordTemplateRows({
                beneficiaries: ['홍길동', '김철수'],
                timeSlots: slots,
                startDate: new Date(2026, 0, 1),
                endDate: new Date(2026, 0, 2),
                resolveSlots: (i, date) => { calls.push([i, date]); return []; },
            });
            expect(calls).toEqual([
                [0, '2026-01-01'], [0, '2026-01-02'],
                [1, '2026-01-01'], [1, '2026-01-02'],
            ]);
        });
    });
});
