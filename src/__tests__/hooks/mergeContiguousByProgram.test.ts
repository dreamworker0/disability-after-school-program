import { describe, it, expect } from 'vitest';
import { mergeContiguousByProgram } from '../../hooks/monthlyActivityReport/utils';

describe('mergeContiguousByProgram — 동일 프로그램 연속 구간 병합', () => {
  it('연속 동일 프로그램(계획틀 6슬롯)을 한 줄로 병합한다', () => {
    const lines = [
      '09:00~09:30 시무식',
      '09:30~12:00 시무식',
      '12:00~13:00 시무식',
      '13:00~15:00 시무식',
      '15:00~17:30 시무식',
      '17:30~18:00 시무식',
    ];
    expect(mergeContiguousByProgram(lines)).toEqual(['09:00~18:00 시무식']);
  });

  it('중간에 시간 공백이 있으면 잇지 않는다', () => {
    const lines = [
      '09:00~09:30 시무식',
      '09:30~12:00 시무식',
      // 12:00~13:00 공백
      '13:00~15:00 시무식',
    ];
    expect(mergeContiguousByProgram(lines)).toEqual([
      '09:00~12:00 시무식',
      '13:00~15:00 시무식',
    ]);
  });

  it('서로 다른 프로그램은 병합하지 않는다', () => {
    const lines = [
      '09:00~09:30 송영서비스',
      '09:30~12:00 자기결정활동계획',
      '12:00~13:00 점심식사',
    ];
    expect(mergeContiguousByProgram(lines)).toEqual(lines);
  });

  it('연속 동일 프로그램만 합치고 다른 프로그램은 분리 유지한다', () => {
    const lines = [
      '13:00~15:00 카페(협)_아쿠아가든',
      '15:00~17:30 카페(협)_아쿠아가든',
      '17:30~18:00 송영서비스',
    ];
    expect(mergeContiguousByProgram(lines)).toEqual([
      '13:00~17:30 카페(협)_아쿠아가든',
      '17:30~18:00 송영서비스',
    ]);
  });

  it('동일 구간 중복(같은 시작·종료·프로그램)은 한 줄로 합친다', () => {
    const lines = [
      '09:00~18:00 시무식',
      '09:00~18:00 시무식',
    ];
    expect(mergeContiguousByProgram(lines)).toEqual(['09:00~18:00 시무식']);
  });

  it('정렬되지 않은 입력도 시작 시간순으로 병합한다', () => {
    const lines = [
      '09:30~12:00 시무식',
      '09:00~09:30 시무식',
    ];
    expect(mergeContiguousByProgram(lines)).toEqual(['09:00~12:00 시무식']);
  });

  it('빈 배열은 빈 배열을 반환한다', () => {
    expect(mergeContiguousByProgram([])).toEqual([]);
  });

  it('프로그램명에 공백이 있어도 시간 파싱이 정확하다', () => {
    const lines = [
      '09:00~09:30 외부 활동 프로그램',
      '09:30~12:00 외부 활동 프로그램',
    ];
    expect(mergeContiguousByProgram(lines)).toEqual(['09:00~12:00 외부 활동 프로그램']);
  });
});
