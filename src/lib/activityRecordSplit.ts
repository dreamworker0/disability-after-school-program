/**
 * 일정 삽입/분할 핵심 로직 (순수 함수).
 *
 * "특정 시간 창[winStart, winEnd)에 프로그램 P를 넣는다"를 기존 기록에 적용할 때,
 * 창과 겹치는 기록을 경계에서 쪼개 겹친 구간만 P로 바꾼다(총 시간 보존, 갭/중복 없음).
 *
 * 모델: 한 기록의 실효 시간 [rs, re) 가 창과 겹치면 최대 3조각으로 나눈다.
 *   [rs, winStart)        → 원래 프로그램/슬롯 유지 (좌측 잔여)
 *   [max(rs,W1), min(re,W2)) → 프로그램 P (슬롯 라벨도 P)
 *   [winEnd, re)          → 원래 프로그램/슬롯 유지 (우측 잔여)
 * 첫 조각은 원본 기록 id 를 재사용(update), 나머지는 새 기록으로 생성(create).
 */

export type RecordPiece = {
  timeSlot: string;
  startTime: string;
  endTime: string;
  programCategory: string;
};

export type WindowSplitResult = {
  /** 원본 기록(id 재사용)을 이 값으로 업데이트 */
  update: RecordPiece;
  /** 추가로 생성할 조각들 (원본의 beneficiaryId/date 등은 호출 측에서 채움) */
  creates: RecordPiece[];
};

/** 'HH:mm' 시간 창과 기록 실효시간이 겹치는지 (경계 접촉은 겹침 아님) */
export function overlapsWindow(eff: { start: string; end: string }, winStart: string, winEnd: string): boolean {
  if (!eff.start || !eff.end) return false;
  return eff.start < winEnd && eff.end > winStart;
}

/**
 * 블록[start,end)에서 시간 창[winStart,winEnd)을 잘라낸 비겹침 잔여 구간(앞/뒤).
 * 일정 삽입 시 겹친 블록의 "원래 프로그램으로 남길" 구간 계산에 사용.
 * 예: 오후2 13:30~15:30, 창 15:00~16:00 → [{13:30,15:00}] / 취미여가 15:30~17:00 → [{16:00,17:00}]
 */
export function windowRemainders(
  block: { start: string; end: string },
  winStart: string,
  winEnd: string,
): { startTime: string; endTime: string }[] {
  const out: { startTime: string; endTime: string }[] = [];
  if (block.start < winStart) out.push({ startTime: block.start, endTime: winStart });
  if (block.end > winEnd) out.push({ startTime: winEnd, endTime: block.end });
  return out;
}

/**
 * 한 기록을 시간 창 기준으로 쪼갠 결과를 계산한다. 겹치지 않으면 null.
 * @param record 원본 기록(슬롯 이름/프로그램)
 * @param eff    원본 기록의 실효 시작/종료 ('HH:mm')
 */
export function splitRecordForWindow(
  record: { timeSlot?: string | null; programCategory?: string | null },
  eff: { start: string; end: string },
  winStart: string,
  winEnd: string,
  program: string,
): WindowSplitResult | null {
  if (!overlapsWindow(eff, winStart, winEnd)) return null;

  const { start: rs, end: re } = eff;
  const origSlot = record.timeSlot || '';
  const origProgram = record.programCategory || '';

  const midStart = rs < winStart ? winStart : rs;
  const midEnd = re > winEnd ? winEnd : re;

  const pieces: RecordPiece[] = [];
  if (rs < winStart) {
    pieces.push({ timeSlot: origSlot, startTime: rs, endTime: winStart, programCategory: origProgram });
  }
  pieces.push({ timeSlot: program, startTime: midStart, endTime: midEnd, programCategory: program });
  if (re > winEnd) {
    pieces.push({ timeSlot: origSlot, startTime: winEnd, endTime: re, programCategory: origProgram });
  }

  const [first, ...rest] = pieces;
  return { update: first, creates: rest };
}
