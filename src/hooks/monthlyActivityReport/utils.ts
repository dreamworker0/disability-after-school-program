import { differenceInMinutes, parse } from 'date-fns';

export const DEFAULT_TEMPLATE = [
  { name: '오전송영', startTime: '09:00', endTime: '09:30' },
  { name: '오전', startTime: '09:30', endTime: '12:00' },
  { name: '점심', startTime: '12:00', endTime: '13:00' },
  { name: '오후1', startTime: '13:00', endTime: '15:00' },
  { name: '오후2', startTime: '15:00', endTime: '17:30' },
  { name: '오후송영', startTime: '17:30', endTime: '18:00' }
];

export const calculateDurationHours = (start: string, end: string) => {
  if (!start || !end) return 0;
  try {
    const s = parse(start, 'HH:mm', new Date());
    const e = parse(end, 'HH:mm', new Date());
    const diff = differenceInMinutes(e, s);
    return diff > 0 ? diff / 60 : 0;
  } catch {
    return 0;
  }
};

/**
 * 출력용 텍스트 줄("HH:MM~HH:MM 프로그램")에서 시간이 인접·중복하고 프로그램명이 같은
 * 항목을 한 구간으로 병합한다. 예) 계획틀 슬롯별로 쪼개진 동일 프로그램 6줄
 * (09:00~09:30 시무식 … 17:30~18:00 시무식) → 09:00~18:00 시무식 한 줄.
 * 중간에 시간 공백이 있으면 잇지 않는다(잘못된 병합 방지). 표시 전용 — 시간 합계엔 영향 없음.
 * 시간 형식이 'HH:MM~HH:MM '(11자 + 공백)으로 고정이라 slice 파싱이 안전하다
 * (프로그램명에 '~'/공백이 있어도 무관).
 */
export function mergeContiguousByProgram(lines: string[]): string[] {
  const parsed = lines
    .map(l => ({ start: l.slice(0, 5), end: l.slice(6, 11), program: l.slice(12) }))
    .filter(p => p.start && p.end)
    .sort((a, b) => a.start.localeCompare(b.start));
  const out: { start: string; end: string; program: string }[] = [];
  for (const e of parsed) {
    const last = out[out.length - 1];
    // 같은 프로그램이고 인접(끝=시작)하거나 겹치면(시작<=직전끝) 구간 확장 — 공백이 있으면 새 줄
    if (last && last.program === e.program && e.start <= last.end) {
      if (e.end > last.end) last.end = e.end;
    } else {
      out.push({ ...e });
    }
  }
  return out.map(p => `${p.start}~${p.end} ${p.program}`);
}

export type FundSource = '국' | '시';
export type SlotCategory = '내부' | '외부' | '협력' | '송영';

export interface FlatSlot {
  date: string;        // 'yyyy-MM-dd'
  dayStr: string;
  dayOfWeek: string;
  provider: string;
  startTime: string;   // 'HH:mm'
  endTime: string;     // 'HH:mm'
  category: SlotCategory;
  program: string;
  hours: number;
}

export interface CitySplitSlot {
  date: string;
  fund: FundSource;
  category: SlotCategory;
  startTime: string;
  endTime: string;
  program: string;
  hours: number;
}

const toMinutes = (hhmm: string): number => {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
};
const fromMinutes = (mins: number): string => {
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
};

/**
 * 시간순으로 정렬한 슬롯들을 누적하면서 국비 한도(nationalCap)까지는 '국',
 * 초과분은 '시'으로 표시한다. 경계를 가로지르는 슬롯은 두 조각으로 분할.
 */
export function assignFundSources(
  flat: FlatSlot[],
  nationalCap: number,
): Map<string, CitySplitSlot[]> {
  const sorted = [...flat].sort((a, b) => {
    if (a.date !== b.date) return a.date.localeCompare(b.date);
    return a.startTime.localeCompare(b.startTime);
  });

  const result = new Map<string, CitySplitSlot[]>();
  const push = (slot: CitySplitSlot) => {
    if (!result.has(slot.date)) result.set(slot.date, []);
    result.get(slot.date)!.push(slot);
  };

  let accumulated = 0;
  for (const s of sorted) {
    if (s.hours <= 0) continue;
    const remaining = nationalCap - accumulated;
    if (remaining >= s.hours) {
      push({
        date: s.date,
        fund: '국',
        category: s.category,
        startTime: s.startTime,
        endTime: s.endTime,
        program: s.program,
        hours: s.hours,
      });
      accumulated += s.hours;
    } else if (remaining <= 0) {
      push({
        date: s.date,
        fund: '시',
        category: s.category,
        startTime: s.startTime,
        endTime: s.endTime,
        program: s.program,
        hours: s.hours,
      });
      accumulated += s.hours;
    } else {
      const startMin = toMinutes(s.startTime);
      const splitMin = startMin + Math.round(remaining * 60);
      const splitTime = fromMinutes(splitMin);
      push({
        date: s.date,
        fund: '국',
        category: s.category,
        startTime: s.startTime,
        endTime: splitTime,
        program: s.program,
        hours: remaining,
      });
      push({
        date: s.date,
        fund: '시',
        category: s.category,
        startTime: splitTime,
        endTime: s.endTime,
        program: s.program,
        hours: s.hours - remaining,
      });
      accumulated += s.hours;
    }
  }
  return result;
}
