import { logger } from '../logger';
import type { CitySplitSlot } from '../../hooks/monthlyActivityReport/utils';
import {
    fmtHours,
    sumFundOf,
    pctOf,
    type CityTotals,
} from '../../components/admin/MonthlyActivity/printViewShared';
import { makeSheetStyler } from './excelSheetStyler';

/** 시비 기록지 표의 1일 행 (화면 CityBody 가 쓰는 것과 동일한 필드) */
export interface ExcelCityRecordRow {
    dayStr: string;
    dayOfWeek: string;
    provider: string;
    noteText: string;
    planSlots: CitySplitSlot[];
    recordSlots: CitySplitSlot[];
}

export interface ExcelMonthlyCityActivityRecordData {
    /** 제목용 월 표기 (예: '6월') */
    monthLabel: string;
    /** 요약표 해당월 (예: '2026-06') */
    month: string;
    /** 작성일자 표기 문자열 (예: '2026. 06. 30.') — Date 생성은 호출 측(테스트 결정성) */
    todayStr: string;
    clientName: string;
    providerName: string;
    organizationName: string;
    /** 국비 수급시간(132/176 등) */
    allottedHours: number;
    /** 시비 수급시간 */
    cityHours: number;
    totalActivityTime: number;
    totalPlannedTime: number;
    programTime: number;
    transTime: number;
    reducedHoursReason: string;
    totals: CityTotals;
    rows: ExcelCityRecordRow[];
}

/** 시비 상세표 컬럼 수: 날짜/요일/제공자 + 계획5 + 기록5 + 특이사항 + 내부/외부/협력/송영/합계 = 19 */
const CITY_NCOL = 19;

/**
 * 시비 기록지 하루치를 엑셀 셀 2차원 배열로 변환한다. (순수 함수)
 * 화면 CityBody 와 동일하게 하루당 max(계획슬롯, 기록슬롯) 행을 만들고, 슬롯 j의 계획/기록을 같은 행에 둔다.
 * 날짜/요일/제공자/특이사항/합계는 첫 행에만 값(나머지는 빈칸) — 호출 측에서 세로 병합한다.
 * 카테고리 시간 4칸은 기록 슬롯의 카테고리에 해당하는 칸에만 값(그 외 0), 합계는 그날 기록시간 합.
 */
export function cityRecordDayToCells(row: ExcelCityRecordRow): (string | number)[][] {
    const len = Math.max(1, row.planSlots.length, row.recordSlots.length);
    const daySum = row.recordSlots.reduce((s, x) => s + x.hours, 0);
    const out: (string | number)[][] = [];
    for (let j = 0; j < len; j++) {
        const p = row.planSlots[j];
        const rec = row.recordSlots[j];
        const cat = rec?.category;
        const recHr = rec?.hours ?? 0;
        out.push([
            j === 0 ? row.dayStr : '',
            j === 0 ? row.dayOfWeek : '',
            j === 0 ? row.provider : '',
            p?.fund ?? '', p?.category ?? '', p?.startTime ?? '', p?.endTime ?? '', p?.program ?? '',
            rec?.fund ?? '', rec?.category ?? '', rec?.startTime ?? '', rec?.endTime ?? '', rec?.program ?? '',
            j === 0 ? row.noteText : '',
            cat === '내부' ? Number(fmtHours(recHr)) : 0,
            cat === '외부' ? Number(fmtHours(recHr)) : 0,
            cat === '협력' ? Number(fmtHours(recHr)) : 0,
            cat === '송영' ? Number(fmtHours(recHr)) : 0,
            j === 0 ? (daySum > 0 ? Number(fmtHours(daySum)) : '') : '',
        ]);
    }
    return out;
}

/**
 * 시비(국/시 분할) 월별 활동기록지를 화면 인쇄본과 동일한 서식으로 엑셀 저장한다.
 * 요약 블록 + 상세표(계획/기록 슬롯 분할) + 합계 행 + 서명란을 하나의 시트에 담고,
 * 하루가 여러 슬롯이면 날짜/요일/제공자/특이사항/합계 셀을 세로 병합한다.
 * 테두리·헤더 배경·가운데 정렬 등 서식이 필요해 ExcelJS 로 생성한다
 * (@e965/xlsx 커뮤니티 버전은 셀 서식을 파일에 기록하지 못함).
 * (직인 이미지는 인쇄 전용이라 엑셀에는 포함하지 않는다.)
 */
export async function downloadMonthlyCityActivityRecordExcel(
    data: ExcelMonthlyCityActivityRecordData,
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
        const fund = sumFundOf(data.totals);
        const pct = pctOf(data.totalActivityTime);
        const plannedStr = Number.isInteger(data.totalPlannedTime)
            ? String(data.totalPlannedTime)
            : data.totalPlannedTime.toFixed(1);

        const wb = new ExcelJS.Workbook();
        const ws = wb.addWorksheet('월별활동기록지');

        // 열 너비 (19열)
        ws.columns = [6, 5, 10, 5, 5, 6, 6, 20, 5, 5, 6, 6, 20, 22, 6, 6, 6, 6, 6].map(w => ({ width: w }));

        const { GRAY, BLUE, PINK, midCenter, midLeft, border, fill, align, bold, decimal, put } = makeSheetStyler(ws);
        const label = { fill: GRAY, bold: true, align: midCenter };
        const t = data.totals;
        // 재원별(오른쪽) 한 행: 라벨(I:N) + 합계(O) + 국비(P:Q) + 시비(R) + 비율(S)
        const catRight = (r: number, text: string, key: keyof CityTotals, ratio: number) => {
            put(r, 9, r, 14, text, { align: midLeft });
            put(r, 15, r, 15, num(t[key].합계), { align: midCenter, numFmt: '0.0' });
            put(r, 16, r, 17, num(t[key].국비), { align: midCenter, numFmt: '0.0' });
            put(r, 18, r, 18, num(t[key].시비), { align: midCenter, numFmt: '0.0' });
            put(r, 19, r, 19, `${ratio}%`, { align: midCenter, fill: GRAY });
        };

        // ── 제목 ──
        const T = ws.addRow([`방과후활동서비스 월별 활동계획 및 기록지 (${data.monthLabel})`]).number;
        ws.mergeCells(T, 1, T, CITY_NCOL);
        ws.getCell(T, 1).font = { bold: true, size: 14 };
        ws.getCell(T, 1).alignment = midCenter;
        ws.getRow(T).height = 24;

        // ── 요약표 (화면과 동일: 왼쪽 메타 + 오른쪽 재원별 합계/국비/시비/비고) ──
        // 행1: 작성자/작성일자 + 오른쪽 헤더(합계·국비·시비·비고)
        put(2, 1, 2, 2, '작성자', label); put(2, 3, 2, 4, data.providerName, { align: midLeft });
        put(2, 5, 2, 6, '작성일자', label); put(2, 7, 2, 8, data.todayStr, { align: midLeft });
        put(2, 9, 2, 14, '', {});
        put(2, 15, 2, 15, '합계', label); put(2, 16, 2, 17, '국비', label); put(2, 18, 2, 18, '시비', label); put(2, 19, 2, 19, '비고', label);
        // 행2: 수급자/담당 + 전체프로그램 이용시간 (재원 합산이라 직접 채움, 비고=시비 비중)
        put(3, 1, 3, 2, '수급자(성명)', label); put(3, 3, 3, 4, data.clientName, { align: midLeft });
        put(3, 5, 3, 6, '담당 제공인력', label); put(3, 7, 3, 8, data.providerName, { align: midLeft });
        put(3, 9, 3, 14, '전체프로그램 이용시간', { align: midLeft });
        put(3, 15, 3, 15, num(fund('합계')), { align: midCenter, numFmt: '0.0' });
        put(3, 16, 3, 17, num(fund('국비')), { align: midCenter, numFmt: '0.0' });
        put(3, 18, 3, 18, num(fund('시비')), { align: midCenter, numFmt: '0.0' });
        put(3, 19, 3, 19, `${pct(fund('시비'))}%`, { align: midCenter, fill: GRAY });
        // 행3: 수급시간(국비/시비) + 자체 내부
        put(4, 1, 4, 2, '수급시간(국비)', label);
        put(4, 3, 4, 4, `${data.allottedHours === 132 ? '■' : '□'} 월 132시간\n${data.allottedHours === 176 ? '■' : '□'} 월 176시간`, { align: midLeft });
        put(4, 5, 4, 6, '수급시간(시비)', label); put(4, 7, 4, 8, `■ 월 ${data.cityHours}시간`, { align: midLeft });
        catRight(4, '자체 내부 프로그램 이용시간', '내부', pct(t.내부.합계));
        ws.getRow(4).height = 30;
        // 행4: 총 활동시간 + 자체 외부
        put(5, 1, 5, 2, '총 활동시간', label); put(5, 3, 5, 8, num(data.totalActivityTime), { align: midCenter, numFmt: '0.0', fill: PINK, bold: true });
        catRight(5, '자체 외부 프로그램 이용시간', '외부', pct(t.외부.합계));
        // 행5: 총 계획시간/프로그램 시간 + 협력기관
        put(6, 1, 6, 2, '총 계획시간', label); put(6, 3, 6, 4, `월 ( ${plannedStr} ) 시간`, { align: midLeft });
        put(6, 5, 6, 6, '프로그램 시간', label); put(6, 7, 6, 8, num(data.programTime), { align: midCenter, numFmt: '0.0' });
        catRight(6, '협력기관 이용시간', '협력', pct(t.협력.합계));
        // 행6: 계획시간 축소 사유/송영시간 + 송영서비스
        put(7, 1, 7, 2, '계획시간 축소 사유', label); put(7, 3, 7, 4, data.reducedHoursReason || '', { align: midLeft });
        put(7, 5, 7, 6, '송영시간', label); put(7, 7, 7, 8, num(data.transTime), { align: midCenter, numFmt: '0.0' });
        catRight(7, '송영서비스 이용시간', '송영', pct(t.송영.합계));
        border(2, 1, 7, CITY_NCOL);

        ws.addRow([]); // 빈 줄

        // ── 상세표 머리글 (2줄) ──
        const h1 = ws.addRow(['날짜', '요일', '서비스제공자', '활동계획', '', '', '', '', '활동기록', '', '', '', '', '개별 특이사항', '내부', '외부', '협력', '송영', '합계']).number;
        const h2 = ws.addRow(['', '', '', '재원', '구분', '시작', '종료', '프로그램', '재원', '구분', '시작', '종료', '프로그램', '', '', '', '', '', '']).number;
        ws.mergeCells(h1, 1, h2, 1);   // 날짜
        ws.mergeCells(h1, 2, h2, 2);   // 요일
        ws.mergeCells(h1, 3, h2, 3);   // 서비스제공자
        ws.mergeCells(h1, 4, h1, 8);   // 활동계획
        ws.mergeCells(h1, 9, h1, 13);  // 활동기록
        ws.mergeCells(h1, 14, h2, 14); // 개별 특이사항
        for (let c = 15; c <= 19; c++) ws.mergeCells(h1, c, h2, c); // 내부~합계
        fill(h1, 1, h2, CITY_NCOL, BLUE); bold(h1, 1, h2, CITY_NCOL); align(h1, 1, h2, CITY_NCOL, midCenter);

        // ── 상세표 본문 (하루당 슬롯 수만큼 행, 날짜/요일/제공자/특이사항/합계 세로 병합) ──
        const firstDataRow = h2 + 1;
        for (const row of data.rows) {
            const dayCells = cityRecordDayToCells(row);
            let start = firstDataRow;
            dayCells.forEach((cells, idx) => {
                const added = ws.addRow(cells);
                if (idx === 0) start = added.number;
            });
            if (dayCells.length > 1) {
                const end = start + dayCells.length - 1;
                for (const c of [1, 2, 3, 14, 19]) ws.mergeCells(start, c, end, c);
            }
        }

        // ── 합계 행 ──
        const totalsRow = ws.addRow([
            '합계', '', '', '', '', '', '', '', '', '', '', '', '', '',
            num(data.totals.내부.합계), num(data.totals.외부.합계), num(data.totals.협력.합계), num(data.totals.송영.합계), num(data.totalActivityTime),
        ]).number;
        ws.mergeCells(totalsRow, 1, totalsRow, 14);
        fill(totalsRow, 1, totalsRow, CITY_NCOL, GRAY); bold(totalsRow, 1, totalsRow, CITY_NCOL);

        // 상세표 전체 테두리 + 정렬 + 소수 서식
        border(h1, 1, totalsRow, CITY_NCOL);
        align(firstDataRow, 1, totalsRow, CITY_NCOL, midCenter);
        align(firstDataRow, 8, totalsRow, 8, midLeft);   // 계획-프로그램
        align(firstDataRow, 13, totalsRow, 13, midLeft); // 기록-프로그램
        align(firstDataRow, 14, totalsRow, 14, midLeft); // 개별 특이사항
        decimal(firstDataRow, 15, totalsRow, 19);        // 내부~합계 소수 한 자리
        // 합계 행 라벨 가운데
        ws.getCell(totalsRow, 1).alignment = midCenter;
        // 총 활동시간 헤더 강조와 통일감 위해 합계칸 살짝 강조
        fill(totalsRow, 19, totalsRow, 19, PINK);

        // ── 서명란 ──
        ws.addRow([]);
        const confirmRow = ws.addRow([`${data.organizationName || '(기관명)'}은 상기 기록지의 내용대로 서비스를 제공하였음을 확인합니다.`]).number;
        ws.mergeCells(confirmRow, 1, confirmRow, CITY_NCOL);
        ws.addRow([]);
        const orgRow = ws.addRow([]).number;
        ws.mergeCells(orgRow, 12, orgRow, CITY_NCOL);
        ws.getCell(orgRow, 12).value = `${data.organizationName || '(기관명)'} (인)`;
        ws.getCell(orgRow, 12).alignment = { horizontal: 'right' };
        const cliRow = ws.addRow([]).number;
        ws.mergeCells(cliRow, 12, cliRow, CITY_NCOL);
        ws.getCell(cliRow, 12).value = `${data.clientName} (인)`;
        ws.getCell(cliRow, 12).alignment = { horizontal: 'right' };

        const buffer = await wb.xlsx.writeBuffer();
        saveAs(new Blob([buffer]), `${filename}.xlsx`);
        return true;
    } catch (err) {
        logger.error('시비 활동기록지 엑셀 생성 오류:', err);
        onError?.('엑셀 생성 중 오류가 발생했습니다.');
        return false;
    }
}
