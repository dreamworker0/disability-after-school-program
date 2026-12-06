import { describe, it, expect } from 'vitest';
import { mergeTimeIntervals, formatTimeIntervals, subtractTimeIntervals, isAutoUnusedNote, type TimeInterval } from '../../lib/timeIntervalMerge';

describe('mergeTimeIntervals', () => {
  it('빈 배열은 빈 배열을 반환한다', () => {
    expect(mergeTimeIntervals([])).toEqual([]);
  });

  it('단일 구간은 그대로 반환한다', () => {
    expect(mergeTimeIntervals([{ start: '09:00', end: '12:00' }])).toEqual([
      { start: '09:00', end: '12:00' },
    ]);
  });

  it('떨어진 구간은 정렬만 하고 합치지 않는다', () => {
    const input: TimeInterval[] = [
      { start: '14:00', end: '16:00' },
      { start: '09:00', end: '10:00' },
    ];
    expect(mergeTimeIntervals(input)).toEqual([
      { start: '09:00', end: '10:00' },
      { start: '14:00', end: '16:00' },
    ]);
  });

  it('겹치는 구간은 하나로 병합하고 end 를 확장한다', () => {
    const input: TimeInterval[] = [
      { start: '09:00', end: '12:00' },
      { start: '11:00', end: '13:00' },
    ];
    expect(mergeTimeIntervals(input)).toEqual([{ start: '09:00', end: '13:00' }]);
  });

  it('맞닿는(start == 직전 end) 구간도 병합한다', () => {
    const input: TimeInterval[] = [
      { start: '09:00', end: '12:00' },
      { start: '12:00', end: '14:00' },
    ];
    expect(mergeTimeIntervals(input)).toEqual([{ start: '09:00', end: '14:00' }]);
  });

  it('완전히 포함되는 구간은 end 를 확장하지 않는다', () => {
    const input: TimeInterval[] = [
      { start: '09:00', end: '18:00' },
      { start: '10:00', end: '12:00' },
    ];
    expect(mergeTimeIntervals(input)).toEqual([{ start: '09:00', end: '18:00' }]);
  });

  it('여러 구간을 연쇄적으로 병합한다', () => {
    const input: TimeInterval[] = [
      { start: '09:00', end: '10:00' },
      { start: '10:00', end: '11:00' },
      { start: '13:00', end: '15:00' },
      { start: '14:30', end: '16:00' },
    ];
    expect(mergeTimeIntervals(input)).toEqual([
      { start: '09:00', end: '11:00' },
      { start: '13:00', end: '16:00' },
    ]);
  });

  it('입력 배열을 변경하지 않는다(불변)', () => {
    const input: TimeInterval[] = [
      { start: '11:00', end: '13:00' },
      { start: '09:00', end: '12:00' },
    ];
    const snapshot = JSON.parse(JSON.stringify(input));
    mergeTimeIntervals(input);
    expect(input).toEqual(snapshot);
  });
});

describe('subtractTimeIntervals', () => {
  it('cover 가 비면 base 를 병합만 해서 반환한다', () => {
    expect(subtractTimeIntervals([{ start: '09:00', end: '12:00' }], [])).toEqual([
      { start: '09:00', end: '12:00' },
    ]);
  });

  it('완전히 덮이면 빈 배열을 반환한다 (숨김 잔재가 완료 기록과 동일 시간)', () => {
    expect(
      subtractTimeIntervals(
        [{ start: '09:30', end: '15:00' }],
        [{ start: '09:30', end: '15:00' }],
      ),
    ).toEqual([]);
  });

  it('부분 겹침은 남는 조각만 반환한다', () => {
    // 숨김 16:00~17:00, 완료 기록 16:00~16:30 → 미이용은 16:30~17:00
    expect(
      subtractTimeIntervals(
        [{ start: '16:00', end: '17:00' }],
        [{ start: '16:00', end: '16:30' }],
      ),
    ).toEqual([{ start: '16:30', end: '17:00' }]);
  });

  it('가운데가 덮이면 양쪽 조각으로 나뉜다', () => {
    expect(
      subtractTimeIntervals(
        [{ start: '09:00', end: '17:00' }],
        [{ start: '12:00', end: '13:00' }],
      ),
    ).toEqual([
      { start: '09:00', end: '12:00' },
      { start: '13:00', end: '17:00' },
    ]);
  });

  it('여러 cover 구간을 모두 차감한다', () => {
    expect(
      subtractTimeIntervals(
        [
          { start: '09:30', end: '15:00' },
          { start: '16:00', end: '17:00' },
        ],
        [
          { start: '10:00', end: '11:30' },
          { start: '11:30', end: '12:30' },
          { start: '16:00', end: '16:30' },
        ],
      ),
    ).toEqual([
      { start: '09:30', end: '10:00' },
      { start: '12:30', end: '15:00' },
      { start: '16:30', end: '17:00' },
    ]);
  });

  it('겹치지 않는 cover 는 영향이 없다', () => {
    expect(
      subtractTimeIntervals(
        [{ start: '09:00', end: '10:00' }],
        [{ start: '13:00', end: '15:00' }],
      ),
    ).toEqual([{ start: '09:00', end: '10:00' }]);
  });
});

describe('isAutoUnusedNote', () => {
  it('자동 생성 형태(단일 구간)를 감지한다', () => {
    expect(isAutoUnusedNote('09:00~09:30 미이용')).toBe(true);
  });

  it('자동 생성 형태(여러 구간)를 감지한다', () => {
    expect(isAutoUnusedNote('09:00~09:30, 10:30~18:00 미이용')).toBe(true);
  });

  it('직원이 쓴 메모는 자동 문구로 보지 않는다', () => {
    expect(isAutoUnusedNote('(결) 14:00~18:00 컨디션 저하')).toBe(false);
    expect(isAutoUnusedNote('14:00~15:00 병원 진료로 미이용')).toBe(false);
    expect(isAutoUnusedNote('오후 미이용')).toBe(false);
    expect(isAutoUnusedNote('')).toBe(false);
  });
});

describe('formatTimeIntervals', () => {
  it('빈 배열은 빈 문자열을 반환한다', () => {
    expect(formatTimeIntervals([])).toBe('');
  });

  it('단일 구간을 HH:mm~HH:mm 로 표시한다', () => {
    expect(formatTimeIntervals([{ start: '09:00', end: '12:00' }])).toBe('09:00~12:00');
  });

  it('여러 구간을 쉼표로 연결한다', () => {
    expect(
      formatTimeIntervals([
        { start: '09:00', end: '11:00' },
        { start: '13:00', end: '16:00' },
      ]),
    ).toBe('09:00~11:00, 13:00~16:00');
  });
});
