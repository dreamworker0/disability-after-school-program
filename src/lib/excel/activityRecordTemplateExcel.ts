import { logger } from '../logger';
import { toLocalDateStr } from '../dateUtils';

// 요일 한글 약어 (일~토). getDay() 인덱스(0=일)와 일치한다.
const DAY_NAMES = ['일', '월', '화', '수', '목', '금', '토'];

/** Date → 로컬 'YYYY-MM-DD'. 공용 dateUtils.toLocalDateStr 로 일원화 (기존 import 호환 위해 재노출). */
export const toLocalYmd = toLocalDateStr;

/** 양식 한 행의 슬롯 정보. program 이 있으면 프로그램 열을 미리 채운다. */
export interface TemplateSlotRow {
    slot: string;
    program?: string;
}

export interface BuildTemplateRowsOptions {
    beneficiaries: string[];
    timeSlots: string[];
    startDate?: Date;
    endDate?: Date;
    excludeWeekends?: boolean;
    excludeHolidays?: boolean;
    holidays?: Record<string, string>;
    /**
     * (이용자 인덱스, 'YYYY-MM-DD') → 그날 생성할 슬롯 행 목록.
     * - 배열 반환: 그 슬롯들로 행 생성 (빈 배열이면 그날 행 생성 안 함)
     * - null 반환: 기본 timeSlots 전체로 폴백
     * 미지정 시 모든 날에 timeSlots 전체를 생성한다 (기존 동작).
     */
    resolveSlots?: (beneficiaryIndex: number, dateYMD: string) => TemplateSlotRow[] | null;
}

/**
 * 활동기록 업로드 양식의 '이용자 × 날짜 × 시간대' 데이터 행을 미리 생성한다. (순수 함수)
 *
 * - 기간/이용자가 충분하지 않으면(startDate·endDate 누락 또는 이용자 0명) 빈 배열을 반환한다.
 *   → 호출 측은 이 경우 샘플 행을 대신 추가한다.
 * - excludeWeekends 가 true 면 토(6)·일(0) 을 건너뛴다.
 * - excludeHolidays 가 true 면 holidays 맵에 있는 날짜(YYYY-MM-DD)를 건너뛴다.
 * - 각 행은 날짜('YYYY-MM-DD (요일)')/이용자/시간대/상태(완료)를 채우고,
 *   resolveSlots 가 프로그램명을 주면 프로그램 열도 미리 채운다.
 */
export function buildActivityRecordTemplateRows({
    beneficiaries,
    timeSlots,
    startDate,
    endDate,
    excludeWeekends = false,
    excludeHolidays = false,
    holidays = {},
    resolveSlots,
}: BuildTemplateRowsOptions): string[][] {
    if (!startDate || !endDate || beneficiaries.length === 0) return [];

    const rows: string[][] = [];
    const end = new Date(endDate);
    for (const [benIndex, name] of beneficiaries.entries()) {
        const currentDate = new Date(startDate);
        while (currentDate <= end) {
            const day = currentDate.getDay();
            const isWeekend = day === 0 || day === 6;

            const dateYMD = toLocalYmd(currentDate);
            const isHoliday = !!holidays[dateYMD];

            const skipWeekend = excludeWeekends && isWeekend;
            const skipHoliday = excludeHolidays && isHoliday;

            if (!skipWeekend && !skipHoliday) {
                const dateString = `${dateYMD} (${DAY_NAMES[day]})`;
                const slotRows: TemplateSlotRow[] =
                    resolveSlots?.(benIndex, dateYMD) ?? timeSlots.map(slot => ({ slot }));
                for (const { slot, program } of slotRows) {
                    // 날짜/이용자/시간대/(계획 프로그램)/상태(완료)를 채우고 나머지는 작성자가 입력
                    rows.push([dateString, name, slot, program ?? '', '', '', '완료', '', '']);
                }
            }
            currentDate.setDate(currentDate.getDate() + 1);
        }
    }
    return rows;
}

/**
 * 실제 활동기록 일괄 업로드용 엑셀 양식을 생성/다운로드한다.
 * 활동계획 양식(activityPlan.ts)과 동일한 구조(본 시트 + 숨김 Data 시트 + 작성안내 시트)를 따른다.
 *
 * 1~5월 과거 데이터 이관이 주 용도이므로, 이용자/대체인력 드롭다운에는
 * **비활성(탈퇴) 이용자·퇴사 직원도 포함**하여 전달해야 한다(호출 측 책임).
 */
export async function downloadActivityRecordTemplateExcel(
    filename = '활동기록_업로드양식',
    {
        onError,
        beneficiaries = [],
        staffNames = [],
        programs = [],
        timeSlots = ['오전송영', '오전', '점심', '오후1', '오후2', '오후송영'],
        statuses = ['완료', '결석'],
        startDate,
        endDate,
        excludeWeekends = false,
        excludeHolidays = false,
        holidays = {},
        resolveSlots,
    }: {
        onError?: (msg: string) => void;
        beneficiaries?: string[];
        staffNames?: string[];
        programs?: string[];
        timeSlots?: string[];
        statuses?: string[];
        startDate?: Date;
        endDate?: Date;
        excludeWeekends?: boolean;
        excludeHolidays?: boolean;
        holidays?: Record<string, string>;
        /** 이용자·날짜별 슬롯 결정 (buildActivityRecordTemplateRows 참고) */
        resolveSlots?: (beneficiaryIndex: number, dateYMD: string) => TemplateSlotRow[] | null;
    } = {},
) {
    try {
        const ExcelJS = (await import('exceljs')).default;
        const { saveAs } = await import('file-saver');

        // 드롭다운에서 찾기 쉽도록 프로그램명을 ㄱ-ㅎ 순으로 정렬
        programs = [...programs].sort((a, b) => a.localeCompare(b, 'ko'));

        const wb = new ExcelJS.Workbook();
        const ws = wb.addWorksheet('활동기록');

        // 헤더 (9열). 프로그램=실제 진행 활동(활동기록 칸), 시작/종료=실제 시간(비우면 계획 시간 적용)
        ws.addRow(['날짜', '이용자', '시간대', '프로그램', '시작', '종료', '상태', '대체인력', '특이사항']);

        // ── 이용자 × 날짜 × 시간대 행 미리 생성 ──
        const templateRows = buildActivityRecordTemplateRows({
            beneficiaries,
            timeSlots,
            startDate,
            endDate,
            excludeWeekends,
            excludeHolidays,
            holidays,
            resolveSlots,
        });

        if (templateRows.length > 0) {
            for (const row of templateRows) ws.addRow(row);
        } else if (startDate && endDate && beneficiaries.length > 0) {
            // 기간·이용자는 있으나 주말/공휴일 제외로 생성된 행이 0건인 경우:
            // 원래 동작과 동일하게 데이터 행을 추가하지 않는다(샘플도 넣지 않음).
        } else {
            // ── 샘플 행 ──
            const defaultName = beneficiaries.length > 0 ? beneficiaries[0] : '홍길동';
            const defaultProg = programs.length > 0 ? programs[0] : '미술교실';
            ws.addRow(['2026-01-02 (목)', defaultName, '오전', defaultProg, '10:00', '11:30', '완료', '', '']);
            ws.addRow(['2026-01-02 (목)', defaultName, '오후1', '', '', '', '결석', '', '컨디션 저하로 결석']);
        }

        // 열 너비 (9열)
        ws.columns = [
            { width: 16 }, // 날짜 (A)
            { width: 12 }, // 이용자 (B)
            { width: 12 }, // 시간대 (C)
            { width: 24 }, // 프로그램 (D)
            { width: 9 },  // 시작 (E)
            { width: 9 },  // 종료 (F)
            { width: 10 }, // 상태 (G)
            { width: 12 }, // 대체인력 (H)
            { width: 34 }, // 특이사항 (I)
        ];

        // ── Data 시트 (드롭다운 소스) ──
        const wsData = wb.addWorksheet('Data');
        wsData.state = 'hidden';

        timeSlots.forEach((slot, i) => { wsData.getCell(`A${i + 1}`).value = slot; });       // A: 시간대
        beneficiaries.forEach((name, i) => { wsData.getCell(`B${i + 1}`).value = name; });    // B: 이용자
        programs.forEach((prog, i) => { wsData.getCell(`C${i + 1}`).value = prog; });         // C: 프로그램
        statuses.forEach((s, i) => { wsData.getCell(`D${i + 1}`).value = s; });               // D: 상태
        staffNames.forEach((name, i) => { wsData.getCell(`E${i + 1}`).value = name; });       // E: 대체인력

        // ── 데이터 검증 (드롭다운) ──
        for (let i = 2; i <= 2000; i++) {
            if (beneficiaries.length > 0) {
                ws.getCell(`B${i}`).dataValidation = {
                    type: 'list', allowBlank: true, formulae: [`Data!$B$1:$B$${beneficiaries.length}`],
                };
            }
            ws.getCell(`C${i}`).dataValidation = {
                type: 'list', allowBlank: true, formulae: [`Data!$A$1:$A$${timeSlots.length}`],
            };
            if (programs.length > 0) {
                ws.getCell(`D${i}`).dataValidation = {
                    type: 'list', allowBlank: true, formulae: [`Data!$C$1:$C$${programs.length}`],
                };
            }
            ws.getCell(`G${i}`).dataValidation = {
                type: 'list', allowBlank: true, formulae: [`Data!$D$1:$D$${statuses.length}`],
            };
            if (staffNames.length > 0) {
                ws.getCell(`H${i}`).dataValidation = {
                    type: 'list', allowBlank: true, formulae: [`Data!$E$1:$E$${staffNames.length}`],
                };
            }
        }

        // ── 작성안내 시트 ──
        const wsGuide = wb.addWorksheet('작성안내');
        wsGuide.addRow(['※ 과거 실제 활동기록을 일괄 등록하기 위한 양식입니다.']);
        wsGuide.addRow(['※ 행은 각 이용자의 활동계획·하루틀(계획틀)에 맞춰 생성되며, 계획에 있는 프로그램명은 미리 채워져 있습니다. (계획·하루틀이 없는 이용자는 기본 시간대로 생성)']);
        wsGuide.addRow(['※ 프로그램·특이사항이 모두 빈 행은 업로드 시 무시됩니다. 해당 없는 행은 지우지 않고 그대로 두셔도 됩니다.']);
        wsGuide.addRow(['※ 날짜는 2026-01-02 처럼 입력하면 요일은 자동으로 표시됩니다.']);
        wsGuide.addRow(['※ [프로그램] 그 시간대에 실제 진행한 활동/프로그램명을 적습니다. → 기록지의 "활동기록" 칸에 출력됩니다. (미리 채워진 내용은 실제와 다르면 수정하세요)']);
        wsGuide.addRow(['※ [시작/종료] 실제 활동 시간을 09:30 처럼 적습니다. 비우면 계획(활동계획)의 시간이 그대로 적용됩니다. (조퇴·부분이용 등 계획과 다른 날만 입력)']);
        wsGuide.addRow(['※ [상태] 결석한 날은 "결석"을 선택하세요. 결석이면 프로그램은 비워도 됩니다. (그 날은 하루 전체가 결석 처리)']);
        wsGuide.addRow(['※ [대체인력] 그날 담당이 바뀌어 대신 지원한 직원이 있을 때만 입력합니다. (평소 담당은 반편성에서 자동 표기)']);
        wsGuide.addRow(['※ [특이사항] 그날의 종합 특이사항·결석 사유를 적습니다. → 기록지의 "특이사항" 칸에 출력됩니다. (같은 날 여러 줄에 적으면 합쳐집니다)']);
        wsGuide.addRow(['※ [이용자] 반드시 등록된 이름과 정확히 같아야 합니다. (미등록 이름은 해당 행이 차단됨)']);
        wsGuide.addRow(['※ [대체인력] 등록 직원이면 자동 연결되고, 미등록(퇴사자 등)이면 이름만 그대로 기록됩니다. (동명이인은 차단)']);
        wsGuide.addRow(['※ 업로드 시, 같은 날짜/같은 이용자의 기존 기록은 모두 새 내용으로 교체됩니다.']);
        wsGuide.getColumn(1).width = 110;

        const buffer = await wb.xlsx.writeBuffer();
        saveAs(new Blob([buffer]), `${filename}.xlsx`);
    } catch (err) {
        logger.error('엑셀 생성 오류:', err);
        if (onError) onError('엑셀 양식 생성 중 오류가 발생했습니다.');
    }
}
