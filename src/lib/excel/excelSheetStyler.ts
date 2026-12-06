/**
 * ExcelJS 워크시트에 테두리·배경·병합 등 서식을 입히는 공용 헬퍼 묶음.
 * 국비/시비 기록지 엑셀이 동일한 스타일(얇은 격자선·헤더 배경·소수 서식)을 공유한다.
 * (@e965/xlsx 커뮤니티 버전은 셀 서식을 파일에 기록하지 못해 ExcelJS 를 쓴다.)
 */
export function makeSheetStyler(ws: import('exceljs').Worksheet) {
    type Align = Partial<import('exceljs').Alignment>;
    const GRAY = 'FFF3F4F6';
    const BLUE = 'FFEFF6FF';
    const PINK = 'FFFDECEF';
    const thin = { style: 'thin' as const, color: { argb: 'FF888888' } };
    const boxBorder = { top: thin, left: thin, bottom: thin, right: thin };
    const fillOf = (argb: string) => ({ type: 'pattern' as const, pattern: 'solid' as const, fgColor: { argb } });
    const midCenter: Align = { vertical: 'middle', horizontal: 'center', wrapText: true };
    const midLeft: Align = { vertical: 'middle', horizontal: 'left', wrapText: true };

    // 사각 영역에 서식 적용 (병합 셀도 테두리가 온전히 보이도록 범위 내 모든 셀에 건다)
    const eachInRange = (r1: number, c1: number, r2: number, c2: number, fn: (cell: import('exceljs').Cell) => void) => {
        for (let r = r1; r <= r2; r++) for (let c = c1; c <= c2; c++) fn(ws.getCell(r, c));
    };
    const border = (r1: number, c1: number, r2: number, c2: number) => eachInRange(r1, c1, r2, c2, cell => { cell.border = boxBorder; });
    const fill = (r1: number, c1: number, r2: number, c2: number, argb: string) => eachInRange(r1, c1, r2, c2, cell => { cell.fill = fillOf(argb); });
    const align = (r1: number, c1: number, r2: number, c2: number, a: Align) => eachInRange(r1, c1, r2, c2, cell => { cell.alignment = a; });
    const bold = (r1: number, c1: number, r2: number, c2: number) => eachInRange(r1, c1, r2, c2, cell => { cell.font = { ...(cell.font ?? {}), bold: true }; });
    const decimal = (r1: number, c1: number, r2: number, c2: number) => eachInRange(r1, c1, r2, c2, cell => { if (typeof cell.value === 'number') cell.numFmt = '0.0'; });

    // 병합 셀에 값+서식을 한 번에 넣는 헬퍼 (단일 셀이면 병합 생략)
    const put = (
        r1: number, c1: number, r2: number, c2: number,
        value: string | number,
        opts: { fill?: string; bold?: boolean; align?: Align; numFmt?: string } = {},
    ) => {
        if (r2 > r1 || c2 > c1) ws.mergeCells(r1, c1, r2, c2);
        const cell = ws.getCell(r1, c1);
        cell.value = value;
        if (opts.fill) cell.fill = fillOf(opts.fill);
        if (opts.bold) cell.font = { ...(cell.font ?? {}), bold: true };
        cell.alignment = opts.align ?? midCenter;
        if (opts.numFmt && typeof value === 'number') cell.numFmt = opts.numFmt;
    };
    return { GRAY, BLUE, PINK, fillOf, midCenter, midLeft, border, fill, align, bold, decimal, put };
}
