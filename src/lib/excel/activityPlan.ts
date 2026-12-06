import { logger } from '../logger';
import { toLocalDateStr } from '../dateUtils';

/** 하루계획틀에서 요일별 슬롯을 가져오는 헬퍼 함수 */
function getTemplateSlotsForDate(
    template: { slots: { id: string; name: string; startTime: string; endTime: string }[]; slotsByWeekday?: Partial<Record<number, { id: string; name: string; startTime: string; endTime: string }[]>> },
    date: Date
): { id: string; name: string; startTime: string; endTime: string }[] {
    const weekday = date.getDay();
    const override = template.slotsByWeekday?.[weekday];
    return override && override.length > 0 ? override : template.slots;
}

export async function downloadActivityPlanTemplateExcel(
    filename = '활동계획_업로드양식',
    { 
        onError, 
        groups = [], 
        programs = [],
        startDate,
        endDate,
        excludeWeekends = false,
        excludeHolidays = false,
        holidays = {},
        timeSlots = ['오전송영', '오전', '점심', '오후1', '오후2', '오후송영'],
        existingPlans = [],
        dailyPlanTemplates,
        groupTemplateMap,
    }: { 
        onError?: (msg: string) => void; 
        groups?: string[]; 
        programs?: string[];
        startDate?: Date;
        endDate?: Date;
        excludeWeekends?: boolean;
        excludeHolidays?: boolean;
        holidays?: Record<string, string>;
        timeSlots?: string[];
        existingPlans?: { date: string; group: string; timeSlot: string; program?: string; dailyPlanTemplateLabel?: string; [key: string]: unknown }[];
        dailyPlanTemplates?: { id: string; label: string; slots: { id: string; name: string; startTime: string; endTime: string }[]; slotsByWeekday?: Partial<Record<number, { id: string; name: string; startTime: string; endTime: string }[]>> }[];
        groupTemplateMap?: Record<string, string[]>;
    } = {},
) {
    try {
        const ExcelJS = (await import('exceljs')).default;
        const { saveAs } = await import('file-saver');

        // 드롭다운에서 찾기 쉽도록 프로그램명을 ㄱ-ㅎ 순으로 정렬
        programs = [...programs].sort((a, b) => a.localeCompare(b, 'ko'));

        const wb = new ExcelJS.Workbook();
        const ws = wb.addWorksheet('활동계획');

        // 헤더 추가 (5열: 하루계획틀 컬럼 추가)
        ws.addRow(['날짜', '배정반', '하루계획틀', '오전/오후', '프로그램']);

        const dayNames = ['일', '월', '화', '수', '목', '금', '토'];

        // 하루계획틀 라벨 목록 (Data 시트용)
        const templateLabels = dailyPlanTemplates
            ? dailyPlanTemplates.map(t => t.label)
            : [];

        if (startDate && endDate && dailyPlanTemplates && groupTemplateMap) {
            // ── 하루계획틀 기반 행 생성 ──
            const end = new Date(endDate);
            
            for (const group of groups) {
                const labels = groupTemplateMap[group];
                const effectiveLabels = labels && labels.length > 0 ? labels : ['(기본)'];

                for (const templateLabel of effectiveLabels) {
                    const template = dailyPlanTemplates.find(t => t.label === templateLabel);
                    const currentDate = new Date(startDate);

                    while (currentDate <= end) {
                        const day = currentDate.getDay();
                        const isWeekend = day === 0 || day === 6;

                        const dateYMD = toLocalDateStr(currentDate);
                        const isHoliday = !!holidays[dateYMD];

                        const skipWeekend = excludeWeekends && isWeekend;
                        const skipHoliday = excludeHolidays && isHoliday;

                        if (!skipWeekend && !skipHoliday) {
                            const dateString = `${dateYMD} (${dayNames[day]})`;

                            if (template && templateLabel !== '(기본)') {
                                // 하루계획틀의 슬롯 사용 (요일별 오버라이드 포함)
                                const slotsForDate = getTemplateSlotsForDate(template, currentDate);
                                for (const slot of slotsForDate) {
                                    const existingPlan = existingPlans.find(
                                        (p) => p.date === dateYMD && p.group === group && p.timeSlot === slot.name && p.dailyPlanTemplateLabel === templateLabel
                                    );
                                    const programName = existingPlan ? existingPlan.program || '' : '';
                                    ws.addRow([dateString, group, templateLabel, slot.name, programName]);
                                }
                            } else {
                                // (기본) 템플릿: 기존 timeSlots 파라미터 사용
                                for (const slot of timeSlots) {
                                    const existingPlan = existingPlans.find(
                                        (p) => p.date === dateYMD && p.group === group && p.timeSlot === slot
                                    );
                                    const programName = existingPlan ? existingPlan.program || '' : '';
                                    ws.addRow([dateString, group, templateLabel, slot, programName]);
                                }
                            }
                        }
                        currentDate.setDate(currentDate.getDate() + 1);
                    }
                }
            }
        } else if (startDate && endDate) {
            // ── 기존 호환 모드 (하루계획틀 없음) ──
            const end = new Date(endDate);
            
            for (const group of groups) {
                const currentDate = new Date(startDate);
                
                while (currentDate <= end) {
                    const day = currentDate.getDay();
                    const isWeekend = day === 0 || day === 6;
                    
                    const dateYMD = toLocalDateStr(currentDate);
                    const isHoliday = !!holidays[dateYMD];

                    const skipWeekend = excludeWeekends && isWeekend;
                    const skipHoliday = excludeHolidays && isHoliday;
                    
                    if (!skipWeekend && !skipHoliday) {
                        const dateString = `${dateYMD} (${dayNames[day]})`;
                        
                        for (const slot of timeSlots) {
                            const existingPlan = existingPlans.find(
                                (p) => p.date === dateYMD && p.group === group && p.timeSlot === slot
                            );
                            const programName = existingPlan ? existingPlan.program || '' : '';
                            ws.addRow([dateString, group, '', slot, programName]);
                        }
                    }
                    currentDate.setDate(currentDate.getDate() + 1);
                }
            }
        } else {
            // ── 샘플 행 (날짜 미지정 시) ──
            const defaultGroup = groups.length > 0 ? groups[0] : 'A';
            const defaultProg1 = programs.length > 0 ? programs[0] : '미술교실';
            const defaultProg2 = programs.length > 1 ? programs[1] : (programs.length > 0 ? programs[0] : '야외산책');
            
            ws.addRow(['2026-05-01 (금)', defaultGroup, '기본형', '오전', defaultProg1]);
            ws.addRow(['2026-05-01 (금)', defaultGroup, '기본형', '오후1', defaultProg2]);
        }

        // 열 너비 (5열)
        ws.columns = [
            { width: 16 }, // 날짜 (A)
            { width: 16 }, // 배정반 (B)
            { width: 18 }, // 하루계획틀 (C)
            { width: 14 }, // 오전/오후 (D)
            { width: 30 }, // 프로그램 (E)
        ];

        // ── Data 시트 (드롭다운 소스) ──
        const wsData = wb.addWorksheet('Data');
        wsData.state = 'hidden';

        // A열: 오전/오후 슬롯 목록
        timeSlots.forEach((slot, i) => {
            wsData.getCell(`A${i + 1}`).value = slot;
        });

        // B열: 배정반 목록
        groups.forEach((group, i) => {
            wsData.getCell(`B${i + 1}`).value = group;
        });

        // C열: 프로그램 목록
        programs.forEach((prog, i) => {
            wsData.getCell(`C${i + 1}`).value = prog;
        });

        // D열: 하루계획틀 라벨 목록
        templateLabels.forEach((label, i) => {
            wsData.getCell(`D${i + 1}`).value = label;
        });

        // ── 데이터 검증 (드롭다운) ──
        for (let i = 2; i <= 1000; i++) {
            // B열: 배정반
            if (groups.length > 0) {
                ws.getCell(`B${i}`).dataValidation = {
                    type: 'list',
                    allowBlank: true,
                    formulae: [`Data!$B$1:$B$${groups.length}`]
                };
            }

            // C열: 하루계획틀
            if (templateLabels.length > 0) {
                ws.getCell(`C${i}`).dataValidation = {
                    type: 'list',
                    allowBlank: true,
                    formulae: [`Data!$D$1:$D$${templateLabels.length}`]
                };
            }

            // D열: 오전/오후
            ws.getCell(`D${i}`).dataValidation = {
                type: 'list',
                allowBlank: true,
                formulae: [`Data!$A$1:$A$${timeSlots.length}`]
            };

            // E열: 프로그램
            if (programs.length > 0) {
                ws.getCell(`E${i}`).dataValidation = {
                    type: 'list',
                    allowBlank: true,
                    formulae: [`Data!$C$1:$C$${programs.length}`]
                };
            }
        }

        // ── 작성안내 시트 ──
        const wsGuide = wb.addWorksheet('작성안내');
        wsGuide.addRow(['※ 활동계획을 일괄 등록하기 위한 양식입니다.']);
        wsGuide.addRow(['※ 날짜는 2026-05-01 처럼 입력하면 요일은 자동으로 표시됩니다.']);
        wsGuide.addRow(['※ 배정반, 하루계획틀, 오전/오후, 프로그램은 드롭다운 목록에서 선택하세요. (드롭다운에 없는 내용은 오류가 발생할 수 있습니다.)']);
        wsGuide.addRow(['※ 하루계획틀은 반별로 사용하는 시간대 구성을 선택합니다. (비워두면 기본 시간대가 적용됩니다.)']);
        wsGuide.addRow(['※ 이미 행이 만들어진 경우, 프로그램명만 선택하여 업로드하면 됩니다.']);
        wsGuide.addRow(['※ 업로드 시, 같은 날짜/같은 반/같은 시간대의 기존 일정은 덮어쓰게 됩니다.']);
        wsGuide.getColumn(1).width = 90;

        const buffer = await wb.xlsx.writeBuffer();
        saveAs(new Blob([buffer]), `${filename}.xlsx`);
    } catch (err) {
        logger.error('엑셀 생성 오류:', err);
        if (onError) onError('엑셀 양식 생성 중 오류가 발생했습니다.');
    }
}
