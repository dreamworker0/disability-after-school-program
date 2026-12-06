import * as XLSX from '@e965/xlsx';
import {
    VoucherRow,
    parseDateString,
    parseAmount,
    parseUsedHours,
    detectYearMonth
} from './voucherParserUtils';

const ctx: Worker = self as unknown as Worker;

ctx.onmessage = (e: MessageEvent<{ arrayBuffer: ArrayBuffer }>) => {
    try {
        const { arrayBuffer } = e.data;
        const data = new Uint8Array(arrayBuffer);
        
        // 엑셀 읽기
        const wb = XLSX.read(data, { type: 'array' });
        
        // '결제승인' 시트가 존재하면 해당 시트를 우선 읽고, 없으면 첫 번째 시트 선택
        const sheetName = wb.SheetNames.find(n => n.includes('결제승인')) || wb.SheetNames[0];
        const ws = wb.Sheets[sheetName];
        
        // 시트 데이터를 JSON 객체 배열로 변환
        const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(ws, { defval: '' });
        
        // 정제 및 유효성 매핑 수행
        const parsed: VoucherRow[] = rows
            .map((r, i) => ({
                seq: i + 1,
                approvedAt: parseDateString(r['승인일시'] || r['결제일시']),
                paymentType: String(r['결제구분'] || ''),
                businessType: String(r['사업유형'] || ''),
                serviceType: String(r['서비스유형'] || r['서비스종류'] || r['서비스명'] || '방과후활동'),
                beneficiaryName: String(r['대상자명'] || r['이용자명'] || r['성명'] || r['수급자명'] || ''),
                targetPersonnel: String(r['대상자 인원'] || ''),
                providerName: String(r['제공인력명'] || ''),
                amount: parseAmount(r['총금액'] || r['결제금액'] || r['금액']),
                usedHours: parseUsedHours(r['총시간'] || r['이용시간'] || r['시간']),
                startTime: String(r['시작시간'] || ''),
                endTime: String(r['종료시간'] || ''),
                paymentMethod: String(r['결제방식'] || ''),
                retroactiveReason: String(r['소급사유'] || ''),
            }))
            .filter(r => r.beneficiaryName);

        // 기준 년월 자동 감지
        const detected = detectYearMonth(parsed);

        ctx.postMessage({
            success: true,
            parsed,
            detectedYearMonth: detected
        });
    } catch (error) {
        ctx.postMessage({
            success: false,
            error: error instanceof Error ? error.message : '엑셀 데이터를 파싱하는 과정에서 알 수 없는 오류가 발생했습니다.'
        });
    }
};
