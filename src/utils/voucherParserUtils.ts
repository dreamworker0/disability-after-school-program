export interface VoucherRow {
    seq: number;
    approvedAt: string;
    paymentType?: string;
    businessType?: string;
    serviceType: string;
    beneficiaryName: string;
    targetPersonnel?: string;
    providerName?: string;
    amount: number;
    usedHours: number;
    startTime?: string;
    endTime?: string;
    paymentMethod?: string;
    retroactiveReason?: string;
}

export function parseAmount(val: unknown): number {
    // NaN 숫자 셀(xlsx 빈 셀 등)이 합산에 전파되지 않도록 유한값만 통과시킨다
    if (typeof val === 'number') return Number.isFinite(val) ? val : 0;
    const str = String(val || '0').replace(/[^0-9.-]+/g, '');
    return Number(str) || 0;
}

/** 430 -> 4시간 30분(4.5), 600 -> 6시간(6.0), 30 -> 30분(0.5), -430 -> -4.5 */
export function parseUsedHours(val: unknown): number {
    const raw = Number(val || 0);
    if (isNaN(raw) || raw === 0) return 0;

    // 음수 HMM 은 절대값으로 환산 후 부호를 되살린다(운영 데이터의 취소 행은 양수다 — ADR-0011) —
    // JS floor/모듈로를 음수에 그대로 쓰면 -430이 -4.5가 아닌 -5.5가 된다
    const sign = raw < 0 ? -1 : 1;
    const abs = Math.abs(raw);
    const hours = Math.floor(abs / 100);
    const minutes = abs % 100;
    return sign * (hours + minutes / 60);
}

export function parseDateString(val: unknown): string {
    if (!val) return '';
    if (typeof val === 'number' && val > 20000) {
        const excelEpoch = new Date(Date.UTC(1899, 11, 30));
        const dt = new Date(excelEpoch.getTime() + val * 86400000);
        return dt.toISOString().split('T')[0];
    }
    let str = String(val).trim();
    str = str.replace(/\.\s*/g, '-').replace(/-+$/, '');
    return str;
}

/**
 * 바우처 결제 행의 "서비스 제공일자"(yyyy-MM-dd)를 구한다.
 * 활동 기록지 대조의 기준 날짜는 A열(승인일시)이 아니라 P열(시작시간)이다.
 * (소급결제는 승인일시가 실제 서비스일보다 늦으므로 승인일시로 매칭하면 어긋난다)
 *
 * P열 시작시간은 `01-05 09:08`처럼 연도가 없는 `MM-DD HH:mm` 형식이 올 수 있어,
 * 그 경우 A열 승인일시의 연도를 빌려 서비스일자를 만든다. 연말·연초 경계
 * (예: 승인 1월 / 서비스 12월)는 연도를 1 보정한다.
 *
 * @param startTime P열 시작시간 (엑셀 시리얼 / `yyyy-MM-dd ...` / `MM-DD HH:mm`)
 * @param approvedAt A열 승인일시 (`yyyy-MM-dd ...`) — 연도 출처·폴백
 * @returns `yyyy-MM-dd` (해석 실패 시 빈 문자열)
 */
export function resolveVoucherServiceDate(startTime?: string, approvedAt?: string): string {
    const st = String(startTime ?? '').trim();

    // 1) 엑셀 시리얼 숫자
    const numVal = Number(st);
    if (st !== '' && !isNaN(numVal) && numVal > 20000) {
        const excelEpoch = new Date(Date.UTC(1899, 11, 30));
        const dt = new Date(excelEpoch.getTime() + numVal * 86400000);
        return dt.toISOString().split('T')[0];
    }

    // 2) 연도가 포함된 전체 날짜 (yyyy-MM-dd / yyyy.MM.dd / yyyy/MM/dd)
    const fullMatch = st.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
    if (fullMatch) {
        const [, y, m, d] = fullMatch;
        return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
    }

    // 3) 연도 없는 MM-DD (HH:mm) — A열 승인일시의 연도를 빌린다
    const mdMatch = st.match(/^(\d{1,2})[-/.](\d{1,2})/);
    const approvedYear = (approvedAt ?? '').match(/^(\d{4})/)?.[1];
    if (mdMatch && approvedYear) {
        const startMonth = parseInt(mdMatch[1], 10);
        const approvedMonth = parseInt((approvedAt ?? '').substring(5, 7), 10) || startMonth;
        let year = parseInt(approvedYear, 10);
        // 연말·연초 경계 보정: 서비스가 12월인데 승인이 다음 해 1월이면 서비스는 전년도
        if (startMonth - approvedMonth > 6) year -= 1;
        else if (approvedMonth - startMonth > 6) year += 1;
        return `${year}-${mdMatch[1].padStart(2, '0')}-${mdMatch[2].padStart(2, '0')}`;
    }

    // 4) 폴백: 승인일시 날짜
    const approvedMatch = (approvedAt ?? '').match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
    if (approvedMatch) {
        const [, y, m, d] = approvedMatch;
        return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
    }
    return '';
}

/** 엑셀 데이터에서 yyyy-MM 감지 — 첫 행의 서비스일자(P열) 기준 */
export function detectYearMonth(rows: VoucherRow[]): string {
    const today = new Date();
    const fallback = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}`;
    const first = rows.find(r => resolveVoucherServiceDate(r.startTime, r.approvedAt).length >= 7);
    if (!first) return fallback;
    return resolveVoucherServiceDate(first.startTime, first.approvedAt).substring(0, 7);
}

export function getRowYearMonth(row: VoucherRow, fallback: string): string {
    // 서비스일자(P열 시작시간) 기준으로 월을 정한다 (소급결제 대비)
    const serviceDate = resolveVoucherServiceDate(row.startTime, row.approvedAt);
    if (/^\d{4}-\d{2}/.test(serviceDate)) {
        return serviceDate.substring(0, 7);
    }
    return fallback;
}
