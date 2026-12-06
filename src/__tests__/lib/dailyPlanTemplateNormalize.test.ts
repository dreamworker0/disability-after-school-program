import { describe, it, expect } from 'vitest';
import {
  normalizeDailyPlanSlots,
  type DailyPlanNormalizeInput,
} from '../../lib/dailyPlanTemplateNormalize';

const slot = (o: Partial<DailyPlanNormalizeInput>): DailyPlanNormalizeInput => ({
  id: 'id1',
  name: '',
  startTime: '09:00',
  endTime: '10:00',
  ...o,
});

describe('normalizeDailyPlanSlots', () => {
  it('name 의 앞뒤 공백을 제거한다', () => {
    const result = normalizeDailyPlanSlots([slot({ name: '  오전  ' })]);
    expect(result[0].name).toBe('오전');
  });

  it('name 이 공백뿐이고 placeholderText 가 있으면 placeholderText 로 대체한다', () => {
    const result = normalizeDailyPlanSlots([slot({ name: '   ', placeholderText: '오전송영' })]);
    expect(result[0].name).toBe('오전송영');
  });

  it('name 이 비어있고 placeholderText 가 없으면 빈 문자열을 유지한다', () => {
    const result = normalizeDailyPlanSlots([slot({ name: '', placeholderText: undefined })]);
    expect(result[0].name).toBe('');
  });

  it('name 이 있으면 placeholderText 가 있어도 trim 된 name 을 쓴다', () => {
    const result = normalizeDailyPlanSlots([slot({ name: ' 산책 ', placeholderText: '오후1' })]);
    expect(result[0].name).toBe('산책');
  });

  it('id·startTime·endTime 은 그대로 전달한다', () => {
    const result = normalizeDailyPlanSlots([
      slot({ id: 'abc', name: 'x', startTime: '13:00', endTime: '15:00' }),
    ]);
    expect(result[0]).toEqual({ id: 'abc', name: 'x', startTime: '13:00', endTime: '15:00' });
  });

  it('출력 객체에는 placeholderText 키가 포함되지 않는다', () => {
    const result = normalizeDailyPlanSlots([slot({ name: 'x', placeholderText: '점심' })]);
    expect('placeholderText' in result[0]).toBe(false);
  });

  it('여러 항목을 순서대로 정규화한다', () => {
    const result = normalizeDailyPlanSlots([
      slot({ id: 'a', name: ' 첫째 ' }),
      slot({ id: 'b', name: '', placeholderText: '둘째' }),
    ]);
    expect(result.map(r => [r.id, r.name])).toEqual([
      ['a', '첫째'],
      ['b', '둘째'],
    ]);
  });

  it('빈 배열은 빈 배열을 반환한다', () => {
    expect(normalizeDailyPlanSlots([])).toEqual([]);
  });
});
