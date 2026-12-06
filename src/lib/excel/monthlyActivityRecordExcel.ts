export interface ExcelMonthlyActivityRecordRow {
    date: Date;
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

export interface ExcelMonthlyActivityRecordData {
    month: string; // 'yyyy-MM'
    clientName: string;
    providerName: string;
    allottedHours: number;
    totalInternalTime: number;
    totalExternalTime: number;
    totalCoopTime: number;
    totalTransTime: number;
    totalPlannedTime: number;
    totalActivityTime: number;
    rows: ExcelMonthlyActivityRecordRow[];
}

/**
 * 월별 활동기록지의 데이터 행 1건을, 엑셀 시트에 넣을 셀 배열로 변환한다.
 * 줄바꿈(\n)은 셀 가독성을 위해 ' / ' 로 치환한다. (순수 함수)
 */
export function monthlyRecordRowToCells(
    r: ExcelMonthlyActivityRecordRow,
): (string | number)[] {
    return [
        r.dayStr,
        r.dayOfWeek,
        r.provider,
        r.planText.replace(/\n/g, ' / '),
        r.recordText.replace(/\n/g, ' / '),
        r.noteText.replace(/\n/g, ' / '),
        r.dailyInternal,
        r.dailyExternal,
        r.dailyCoop,
        r.dailyTrans,
    ];
}

export async function downloadMonthlyActivityRecordExcel(
    data: ExcelMonthlyActivityRecordData,
    filename = '월별활동기록지',
    { onError }: { onError?: (msg: string) => void } = {},
) {
    if (!data.rows || data.rows.length === 0) {
        onError?.('다운로드할 데이터가 없습니다.');
        return false;
    }

    const XLSX = await import('@e965/xlsx');

    const summaryRows = [
        ['월별 활동계획 및 기록지'],
        ['수급자', data.clientName, '제공인력', data.providerName, '해당월', data.month],
        ['총계획시간(시간)', data.totalPlannedTime, '총활동시간(시간)', data.totalActivityTime],
        ['내부시간(시간)', data.totalInternalTime, '외부시간(시간)', data.totalExternalTime, '협력시간(시간)', data.totalCoopTime, '송영시간(시간)', data.totalTransTime],
        []
    ];

    const dataHeaders = ['날짜', '요일', '서비스제공자', '활동계획', '활동기록', '특이사항', '내부(h)', '외부(h)', '협력(h)', '송영(h)'];
    const rowData = data.rows.map(monthlyRecordRowToCells);

    const ws = XLSX.utils.aoa_to_sheet([...summaryRows, dataHeaders, ...rowData]);

    ws['!cols'] = [
        { wch: 8 },   // 날짜
        { wch: 6 },   // 요일
        { wch: 12 },  // 서비스제공자
        { wch: 40 },  // 활동계획
        { wch: 40 },  // 활동기록
        { wch: 25 },  // 특이사항
        { wch: 8 },   // 내부
        { wch: 8 },   // 외부
        { wch: 8 },   // 협력
        { wch: 8 },   // 송영
    ];

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, '월별활동기록지');
    XLSX.writeFile(wb, `${filename}.xlsx`);
}
