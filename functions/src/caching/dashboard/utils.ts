/**
 * 대시보드 통계 계산용 유틸리티 함수 모음
 */

export function computeDuration(startTime: unknown, endTime: unknown): number {
    if (!startTime || !endTime || typeof startTime !== "string" || typeof endTime !== "string") return 0;
    const [sh, sm] = startTime.split(":").map(Number);
    const [eh, em] = endTime.split(":").map(Number);
    if (isNaN(sh) || isNaN(sm) || isNaN(eh) || isNaN(em)) return 0;
    let dur = (eh * 60 + em) - (sh * 60 + sm);
    if (dur <= 0) dur += 1440;
    if (dur <= 0 || dur >= 1440) return 0;
    return dur;
}

export function toDate(ts: unknown): Date | null {
    if (!ts) return null;
    if (typeof (ts as { toDate?: unknown }).toDate === "function") {
        return (ts as { toDate: () => Date }).toDate();
    }
    if (ts instanceof Date) return ts;
    const d = new Date(ts as string | number);
    return isNaN(d.getTime()) ? null : d;
}
