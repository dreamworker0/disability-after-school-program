import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
    downloadMonthlyActivityRecordExcel,
    downloadMonthlyCityActivityRecordExcel,
    downloadMonthlyNationalActivityRecordExcel,
    type ExcelMonthlyActivityRecordData,
    type ExcelMonthlyCityActivityRecordData,
    type ExcelMonthlyNationalActivityRecordData,
} from '../../lib/excel/activityRecord';
import type { CityTotals } from '../../components/admin/MonthlyActivity/printViewShared';

// xlsx 라이브러리 mock
const mockWriteFile = vi.fn();
const mockAoaToSheet = vi.fn().mockReturnValue({});
const mockBookNew = vi.fn().mockReturnValue({});
const mockBookAppendSheet = vi.fn();

vi.mock('@e965/xlsx', () => ({
    utils: {
        aoa_to_sheet: mockAoaToSheet,
        book_new: mockBookNew,
        book_append_sheet: mockBookAppendSheet,
    },
    writeFile: mockWriteFile,
}));

// 시비 export 는 서식(테두리·병합·배경) 때문에 ExcelJS + file-saver 를 사용한다.
const mockSaveAs = vi.fn();
const mockMergeCells = vi.fn();
const mockAddRow = vi.fn((arr: unknown[]) => { void arr; return { number: mockAddRow.mock.calls.length, height: 0 }; });
const mockGetCell = vi.fn(() => ({}) as Record<string, unknown>);
const mockGetRow = vi.fn(() => ({ height: 0 }));
const mockWriteBuffer = vi.fn().mockResolvedValue(new ArrayBuffer(8));

vi.mock('file-saver', () => ({ saveAs: mockSaveAs }));
vi.mock('exceljs', () => ({
    default: {
        Workbook: class {
            xlsx = { writeBuffer: mockWriteBuffer };
            addWorksheet() {
                return {
                    columns: [],
                    mergeCells: mockMergeCells,
                    addRow: mockAddRow,
                    getCell: mockGetCell,
                    getRow: mockGetRow,
                };
            }
        },
    },
}));

describe('excelExport - downloadMonthlyActivityRecordExcel', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('데이터가 비어있을 경우 에러 콜백을 호출하고 false를 반환한다', async () => {
        const mockOnError = vi.fn();
        const emptyData: ExcelMonthlyActivityRecordData = {
            month: '2026-05',
            clientName: '홍길동',
            providerName: '이순신',
            allottedHours: 100,
            totalInternalTime: 0,
            totalExternalTime: 0,
            totalCoopTime: 0,
            totalTransTime: 0,
            totalPlannedTime: 0,
            totalActivityTime: 0,
            rows: [],
        };

        const result = await downloadMonthlyActivityRecordExcel(emptyData, '테스트', { onError: mockOnError });

        expect(result).toBe(false);
        expect(mockOnError).toHaveBeenCalledWith('다운로드할 데이터가 없습니다.');
        expect(mockWriteFile).not.toHaveBeenCalled();
    });

    it('데이터가 존재할 경우 xlsx를 통해 엑셀 파일을 생성하고 다운로드한다', async () => {
        const validData: ExcelMonthlyActivityRecordData = {
            month: '2026-05',
            clientName: '홍길동',
            providerName: '이순신',
            allottedHours: 120,
            totalInternalTime: 4,
            totalExternalTime: 2,
            totalCoopTime: 0,
            totalTransTime: 1,
            totalPlannedTime: 7,
            totalActivityTime: 7,
            rows: [
                {
                    date: new Date('2026-05-01'),
                    dayStr: '01',
                    dayOfWeek: '금',
                    provider: '이순신',
                    planText: '미술교실\n오후활동',
                    recordText: '미술 참여\n산책',
                    noteText: '특이사항 없음',
                    dailyInternal: 4,
                    dailyExternal: 2,
                    dailyCoop: 0,
                    dailyTrans: 1,
                }
            ],
        };

        await downloadMonthlyActivityRecordExcel(validData, '월별활동기록지_홍길동');

        // aoa_to_sheet 가 불렸는지 확인
        expect(mockAoaToSheet).toHaveBeenCalled();
        const aoaCallArgs = mockAoaToSheet.mock.calls[0][0];
        // 헤더 요약 5줄 + 데이터 헤더 1줄 + 데이터 행 1줄 = 7줄
        expect(aoaCallArgs.length).toBe(7);
        // 개행문자(\n)가 ' / ' 로 치환되었는지 검증
        expect(aoaCallArgs[6][3]).toBe('미술교실 / 오후활동'); // planText
        expect(aoaCallArgs[6][4]).toBe('미술 참여 / 산책'); // recordText
        
        expect(mockBookNew).toHaveBeenCalled();
        expect(mockBookAppendSheet).toHaveBeenCalled();
        expect(mockWriteFile).toHaveBeenCalledWith(expect.anything(), '월별활동기록지_홍길동.xlsx');
    });
});

describe('excelExport - downloadMonthlyCityActivityRecordExcel', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    const cat = (합계: number, 국비: number, 시비: number) => ({ 합계, 국비, 시비 });
    const totals: CityTotals = {
        내부: cat(3, 1, 2),
        외부: cat(2, 2, 0),
        협력: cat(0, 0, 0),
        송영: cat(1, 0, 1),
    };
    const validData: ExcelMonthlyCityActivityRecordData = {
        monthLabel: '6월',
        month: '2026-06',
        todayStr: '2026. 06. 30.',
        clientName: '손혜진',
        providerName: '김복지',
        organizationName: '사단법인인천장애인부모연대',
        allottedHours: 176,
        cityHours: 40,
        totalActivityTime: 6,
        totalPlannedTime: 6,
        programTime: 5,
        transTime: 1,
        reducedHoursReason: '',
        totals,
        rows: [
            {
                dayStr: '26', dayOfWeek: '금', provider: '김복지', noteText: '',
                planSlots: [
                    { date: '2026-06-26', fund: '국', category: '내부', startTime: '10:00', endTime: '11:30', program: 'e스포츠', hours: 1.5 },
                    { date: '2026-06-26', fund: '시', category: '송영', startTime: '09:30', endTime: '10:00', program: '오전송영', hours: 0.5 },
                ],
                recordSlots: [
                    { date: '2026-06-26', fund: '국', category: '내부', startTime: '10:00', endTime: '11:30', program: 'e스포츠', hours: 1.5 },
                    { date: '2026-06-26', fund: '시', category: '송영', startTime: '09:30', endTime: '10:00', program: '오전송영', hours: 0.5 },
                ],
            },
        ],
    };

    it('데이터가 비어있으면 에러 콜백을 호출하고 false를 반환한다', async () => {
        const onError = vi.fn();
        const result = await downloadMonthlyCityActivityRecordExcel(
            { ...validData, rows: [] }, '테스트', { onError },
        );
        expect(result).toBe(false);
        expect(onError).toHaveBeenCalledWith('다운로드할 데이터가 없습니다.');
        expect(mockSaveAs).not.toHaveBeenCalled();
    });

    it('요약·상세표·서명란을 담은 시트를 병합·서식과 함께 저장한다', async () => {
        const result = await downloadMonthlyCityActivityRecordExcel(validData, '월별활동기록지_손혜진');
        expect(result).toBe(true);

        // 제목 행이 첫 addRow 로 들어간다
        expect((mockAddRow.mock.calls[0][0] as (string | number)[])[0])
            .toBe('방과후활동서비스 월별 활동계획 및 기록지 (6월)');

        // 상세표 본문 행에 슬롯 프로그램이 포함된다 (하루 2슬롯 → e스포츠/오전송영)
        const allRows = mockAddRow.mock.calls.map((c) => (c[0] as (string | number)[]).join('|'));
        expect(allRows.some((line) => line.includes('e스포츠'))).toBe(true);
        expect(allRows.some((line) => line.includes('오전송영'))).toBe(true);

        // 병합(제목/헤더/하루 슬롯 등)과 저장이 호출된다
        expect(mockMergeCells).toHaveBeenCalled();
        expect(mockWriteBuffer).toHaveBeenCalled();
        expect(mockSaveAs).toHaveBeenCalledWith(expect.anything(), '월별활동기록지_손혜진.xlsx');
    });
});

describe('excelExport - downloadMonthlyNationalActivityRecordExcel', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    const validData: ExcelMonthlyNationalActivityRecordData = {
        monthLabel: '2026년 06월',
        month: '2026-06',
        todayStr: '2026-07-01',
        clientName: '강주원',
        providerName: '손혜진',
        organizationName: '사단법인인천장애인부모연대',
        allottedHours: 132,
        totalInternalTime: 38,
        totalExternalTime: 16.5,
        totalCoopTime: 6,
        totalTransTime: 10,
        totalPlannedTime: 73.5,
        totalActivityTime: 70.5,
        programTime: 60.5,
        reducedHoursReason: '',
        rows: [
            {
                dayStr: '1', dayOfWeek: '월', provider: '손혜진',
                planText: '08:30~09:00 오전송영\n12:30~13:30 공원산책',
                recordText: '08:30~09:00 오전송영\n12:30~13:30 공원산책',
                noteText: '',
                dailyInternal: 2, dailyExternal: 1.5, dailyCoop: 0, dailyTrans: 0.5,
            },
        ],
    };

    it('데이터가 비어있으면 에러 콜백을 호출하고 false를 반환한다', async () => {
        const onError = vi.fn();
        const result = await downloadMonthlyNationalActivityRecordExcel(
            { ...validData, rows: [] }, '테스트', { onError },
        );
        expect(result).toBe(false);
        expect(onError).toHaveBeenCalledWith('다운로드할 데이터가 없습니다.');
        expect(mockSaveAs).not.toHaveBeenCalled();
    });

    it('국비 요약표·상세표를 병합·서식과 함께 저장한다', async () => {
        const result = await downloadMonthlyNationalActivityRecordExcel(validData, '월별활동기록지_강주원');
        expect(result).toBe(true);

        // 제목 행이 첫 addRow 로 들어간다
        expect((mockAddRow.mock.calls[0][0] as (string | number)[])[0])
            .toBe('방과후활동서비스 월별 활동계획 및 기록지 (2026년 06월)');
        // 상세표 머리글이 addRow 로 들어간다 (10열)
        const allRows = mockAddRow.mock.calls.map((c) => (c[0] as (string | number)[]).join('|'));
        expect(allRows.some((line) => line.startsWith('날짜|요일|서비스제공자|활동계획|활동기록'))).toBe(true);

        expect(mockMergeCells).toHaveBeenCalled();
        expect(mockWriteBuffer).toHaveBeenCalled();
        expect(mockSaveAs).toHaveBeenCalledWith(expect.anything(), '월별활동기록지_강주원.xlsx');
    });
});
