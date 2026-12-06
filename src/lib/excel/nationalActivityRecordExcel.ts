import { logger } from '../logger';
import { fmtHours, pctOf } from '../../components/admin/MonthlyActivity/printViewShared';
import { makeSheetStyler } from './excelSheetStyler';

/** 국비 상세표의 1일 행 (화면 국비 표와 동일한 필드) */
export interface ExcelMonthlyNationalRecordRow {
    dayStr: string;
    dayOfWeek: string;
    provider: string;
    planText: string;
    recordText: string;
    noteText: string;
    dailyInternal: number;
    dailyExternal: number;
    dailyCoop: number;
    dailyTrans: number;
}

export interface ExcelMonthlyNationalActivityRecordData {
    /** 제목용 월 표기 (예: '2026년 06월') */
    monthLabel: string;
    /** 요약표 해당월 (예: '2026-06') */
    month: string;
    /** 작성일자 표기 문자열 */
    todayStr: string;
    clientName: string;
    providerName: string;
    organizationName: string;
    allottedHours: number;
    totalInternalTime: number;
    totalExternalTime: number;
    totalCoopTime: number;
    totalTransTime: number;
    totalPlannedTime: number;
    totalActivityTime: number;
    programTime: number;
    reducedHoursReason: string;
    rows: ExcelMonthlyNationalRecordRow[];
}

/**
 * 국비(비시비) 월별 활동기록지를 화면 인쇄본과 동일한 서식으로 엑셀 저장한다.
 * 상단 요약표(왼쪽 메타 + 오른쪽 카테고리별 이용시간·비율) + 10열 상세표 + 합계 행 + 서명란.
 * 시비 함수와 동일하게 ExcelJS 로 테두리·병합·배경·정렬을 적용한다.
 */
export async function downloadMonthlyNationalActivityRecordExcel(
    data: ExcelMonthlyNationalActivityRecordData,
    filename = '월별활동기록지',
    { onError }: { onError?: (msg: string) => void } = {},
) {
    if (!data.rows || data.rows.length === 0) {
        onError?.('다운로드할 데이터가 없습니다.');
        return false;
    }

    try {
        const ExcelJS = (await import('exceljs')).default;
        const { saveAs } = await import('file-saver');

        const num = (n: number) => Number(fmtHours(n));
        const pct = pctOf(data.totalActivityTime);
        const plannedStr = Number.isInteger(data.totalPlannedTime)
            ? String(data.totalPlannedTime)
            : data.totalPlannedTime.toFixed(1);

        const wb = new ExcelJS.Workbook();
        const ws = wb.addWorksheet('월별활동기록지');
        const NCOL = 10;
        ws.columns = [8, 6, 12, 40, 40, 25, 8, 8, 8, 8].map(w => ({ width: w }));

        const { GRAY, BLUE, PINK, midCenter, midLeft, border, fill, align, bold, decimal, put } = makeSheetStyler(ws);
        const label = { fill: GRAY, bold: true, align: midCenter };
        const ORANGE = 'FFFFEDD5';

        // ── 제목 ──
        const T = ws.addRow([`방과후활동서비스 월별 활동계획 및 기록지 (${data.monthLabel})`]).number;
        ws.mergeCells(T, 1, T, NCOL);
        ws.getCell(T, 1).font = { bold: true, size: 14 };
        ws.getCell(T, 1).alignment = midCenter;
        ws.getRow(T).height = 24;

        // ── 요약표 (화면과 동일: 왼쪽 메타 + 오른쪽 카테고리별 이용시간/비율) ──
        put(2, 1, 2, 2, '작성자', label); put(2, 3, 2, 3, data.providerName, { align: midLeft });
        put(2, 4, 2, 4, '작성일자', label); put(2, 5, 2, 5, data.todayStr, { align: midLeft });
        put(2, 6, 2, 10, data.month, { align: midCenter });

        put(3, 1, 3, 2, '수급자(성명)', label); put(3, 3, 3, 3, data.clientName, { align: midLeft });
        put(3, 4, 3, 4, '담당 제공인력', label); put(3, 5, 3, 10, data.providerName, { align: midLeft });

        // 수급시간(행4-5 병합) / 총 활동시간(헤더 행4, 값 행5) + 자체 내부·외부(오른쪽)
        put(4, 1, 5, 2, '수급시간', label);
        // 방과후 서식의 수급시간 칸은 단일 항목 — 인쇄 미리보기(printViewParts)와 동일하게 실제 값을 찍는다.
        put(4, 3, 5, 3, `■ 월 ${data.allottedHours}시간`, { align: midLeft });
        put(4, 4, 4, 5, '총 활동시간', { fill: ORANGE, bold: true });
        put(5, 4, 5, 5, num(data.totalActivityTime), { fill: PINK, bold: true, numFmt: '0.0' });
        put(4, 6, 4, 6, '자체 내부 프로그램 이용시간', { align: midLeft });
        put(4, 7, 4, 8, num(data.totalInternalTime), { numFmt: '0.0' });
        put(4, 9, 4, 10, `${pct(data.totalInternalTime)}%`, { fill: GRAY });
        put(5, 6, 5, 6, '자체 외부 프로그램 이용시간', { align: midLeft });
        put(5, 7, 5, 8, num(data.totalExternalTime), { numFmt: '0.0' });
        put(5, 9, 5, 10, `${pct(data.totalExternalTime)}%`, { fill: GRAY });

        // 총 계획시간 / 프로그램·송영시간 헤더 + 협력기관(오른쪽)
        put(6, 1, 6, 2, '총 계획시간', label); put(6, 3, 6, 3, `월 ( ${plannedStr} ) 시간`, { align: midCenter });
        put(6, 4, 6, 4, '프로그램 시간', { fill: ORANGE, bold: true }); put(6, 5, 6, 5, '송영시간', { fill: ORANGE, bold: true });
        put(6, 6, 6, 6, '협력기관 이용시간', { align: midLeft });
        put(6, 7, 6, 8, num(data.totalCoopTime), { numFmt: '0.0' });
        put(6, 9, 6, 10, `${pct(data.totalCoopTime)}%`, { fill: GRAY });

        // 계획시간 축소 사유 / 프로그램·송영 값 + 송영서비스(오른쪽)
        put(7, 1, 7, 2, '계획시간 축소 사유', label); put(7, 3, 7, 3, data.reducedHoursReason || '', { align: midLeft });
        put(7, 4, 7, 4, num(data.programTime), { numFmt: '0.0' }); put(7, 5, 7, 5, num(data.totalTransTime), { numFmt: '0.0' });
        put(7, 6, 7, 6, '송영서비스 이용시간', { align: midLeft });
        put(7, 7, 7, 8, num(data.totalTransTime), { numFmt: '0.0' });
        put(7, 9, 7, 10, `${pct(data.totalTransTime)}%`, { fill: GRAY });
        border(2, 1, 7, NCOL);
        ws.getRow(4).height = 30;

        ws.addRow([]); // 빈 줄

        // ── 상세표 머리글 (1줄) ──
        const h = ws.addRow(['날짜', '요일', '서비스제공자', '활동계획', '활동기록', '개별 특이사항', '내부', '외부', '협력', '송영']).number;
        fill(h, 1, h, NCOL, BLUE); bold(h, 1, h, NCOL); align(h, 1, h, NCOL, midCenter);

        // ── 상세표 본문 (하루 1행) ──
        const firstDataRow = h + 1;
        for (const r of data.rows) {
            ws.addRow([
                r.dayStr, r.dayOfWeek, r.provider,
                r.planText, r.recordText, r.noteText,
                num(r.dailyInternal), num(r.dailyExternal), num(r.dailyCoop), num(r.dailyTrans),
            ]);
        }
        const lastDataRow = firstDataRow + data.rows.length - 1;

        // ── 합계 행 ──
        const totalsRow = ws.addRow([
            '합계', '', '', '', '', '',
            num(data.totalInternalTime), num(data.totalExternalTime), num(data.totalCoopTime), num(data.totalTransTime),
        ]).number;
        ws.mergeCells(totalsRow, 1, totalsRow, 6);
        fill(totalsRow, 1, totalsRow, NCOL, GRAY); bold(totalsRow, 1, totalsRow, NCOL);
        ws.getCell(totalsRow, 1).alignment = midCenter;

        // 상세표 전체 테두리 + 정렬 + 소수 서식
        border(h, 1, totalsRow, NCOL);
        align(firstDataRow, 1, lastDataRow, NCOL, midCenter);
        align(firstDataRow, 4, lastDataRow, 4, midLeft); // 활동계획
        align(firstDataRow, 5, lastDataRow, 5, midLeft); // 활동기록
        align(firstDataRow, 6, lastDataRow, 6, midLeft); // 개별 특이사항
        decimal(firstDataRow, 7, totalsRow, NCOL);       // 내부~송영 소수 한 자리

        // ── 서명란 ──
        ws.addRow([]);
        const confirmRow = ws.addRow([`${data.organizationName || '(기관명)'}은 상기 기록지의 내용대로 서비스를 제공하였음을 확인합니다.`]).number;
        ws.mergeCells(confirmRow, 1, confirmRow, NCOL);
        ws.addRow([]);
        const orgRow = ws.addRow([]).number;
        ws.mergeCells(orgRow, 6, orgRow, NCOL);
        ws.getCell(orgRow, 6).value = `${data.organizationName || '(기관명)'} (인)`;
        ws.getCell(orgRow, 6).alignment = { horizontal: 'right' };
        const cliRow = ws.addRow([]).number;
        ws.mergeCells(cliRow, 6, cliRow, NCOL);
        ws.getCell(cliRow, 6).value = `${data.clientName} (인)`;
        ws.getCell(cliRow, 6).alignment = { horizontal: 'right' };

        const buffer = await wb.xlsx.writeBuffer();
        saveAs(new Blob([buffer]), `${filename}.xlsx`);
        return true;
    } catch (err) {
        logger.error('국비 활동기록지 엑셀 생성 오류:', err);
        onError?.('엑셀 생성 중 오류가 발생했습니다.');
        return false;
    }
}
