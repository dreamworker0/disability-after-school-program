import { describe, it, expect } from 'vitest';
import { buildFanoutPlans, type FanoutInputRow } from '../../lib/activityPlanDirectInputFanout';
import type { ClassMatching } from '../../types/classMatching';
import type { BeneficiaryMonthlyActivity } from '../../types/beneficiaryMonthlyActivity';

const row = (o: Partial<FanoutInputRow>): FanoutInputRow => ({
  date: '2026-06-01',
  group: 'A',
  timeSlot: '오전' as FanoutInputRow['timeSlot'],
  program: '미술',
  ...o,
});

const matching = (o: Partial<ClassMatching>): ClassMatching =>
  ({ id: 'm', group: 'A', beneficiaryId: 'b', ...o } as unknown as ClassMatching);

const activity = (o: Partial<BeneficiaryMonthlyActivity>): BeneficiaryMonthlyActivity =>
  ({ beneficiaryId: 'b', dailyPlanTemplateId: undefined, ...o } as unknown as BeneficiaryMonthlyActivity);

describe('buildFanoutPlans', () => {
  it('계획틀 미지정 행은 해당 반의 배정된 모든 이용자 각각에게 fan-out 한다', () => {
    const matchings = [
      matching({ group: 'A', beneficiaryId: 'b1' }),
      matching({ group: 'A', beneficiaryId: 'b2' }),
    ];
    const result = buildFanoutPlans([row({ templateId: undefined, group: 'A' })], matchings, []);
    
    // 이제 beneficiaryId가 있는 개별 일정이 2건 생성되어야 함
    expect(result).toHaveLength(2);
    expect(result.map(p => p.beneficiaryId)).toEqual(['b1', 'b2']);
    expect(result[0]).toMatchObject({ date: '2026-06-01', group: 'A', timeSlot: '오전', program: '미술' });
  });

  it('계획틀 지정 + 멤버 존재 시 같은 반·같은 계획틀 이용자 각각에게 fan-out 한다', () => {
    const matchings = [
      matching({ group: 'A', beneficiaryId: 'b1' }),
      matching({ group: 'A', beneficiaryId: 'b2' }),
    ];
    const activities = [
      activity({ beneficiaryId: 'b1', dailyPlanTemplateId: 't1' }),
      activity({ beneficiaryId: 'b2', dailyPlanTemplateId: 't1' }),
    ];
    const result = buildFanoutPlans([row({ templateId: 't1', group: 'A' })], matchings, activities);
    
    expect(result).toHaveLength(2);
    expect(result.map(p => p.beneficiaryId)).toEqual(['b1', 'b2']);
    expect(result[0]).toMatchObject({ date: '2026-06-01', group: 'A', timeSlot: '오전', program: '미술' });
  });

  it('계획틀 지정이라도 같은 반·같은 계획틀 멤버가 없으면 해당 반의 배정된 모든 이용자 각각에게 fan-out 한다', () => {
    const matchings = [
      matching({ group: 'A', beneficiaryId: 'b1' }),
      matching({ group: 'A', beneficiaryId: 'b2' }),
    ];
    const activities = [
      activity({ beneficiaryId: 'b1', dailyPlanTemplateId: 't-other' }),
      activity({ beneficiaryId: 'b2', dailyPlanTemplateId: 't-other' }),
    ];
    const result = buildFanoutPlans([row({ templateId: 't1', group: 'A' })], matchings, activities);
    
    // 계획틀 매칭은 실패했으나, 해당 반의 모든 이용자 각각에 대해 복제 생성되어야 함
    expect(result).toHaveLength(2);
    expect(result.map(p => p.beneficiaryId)).toEqual(['b1', 'b2']);
  });

  it('다른 반 멤버는 제외하고, 일치하는 반·계획틀만 fan-out 한다', () => {
    const matchings = [
      matching({ group: 'A', beneficiaryId: 'b1' }),
      matching({ group: 'B', beneficiaryId: 'b2' }),
    ];
    const activities = [
      activity({ beneficiaryId: 'b1', dailyPlanTemplateId: 't1' }),
      activity({ beneficiaryId: 'b2', dailyPlanTemplateId: 't1' }),
    ];
    const result = buildFanoutPlans([row({ group: 'A', templateId: 't1' })], matchings, activities);
    
    expect(result).toHaveLength(1);
    expect(result[0].beneficiaryId).toBe('b1');
  });

  it('여러 행을 입력 순서대로 누적해 변환한다', () => {
    const matchings = [
      matching({ group: 'A', beneficiaryId: 'b1' }),
      matching({ group: 'A', beneficiaryId: 'b2' }),
    ];
    const activities = [
      activity({ beneficiaryId: 'b1', dailyPlanTemplateId: 't1' }),
      activity({ beneficiaryId: 'b2', dailyPlanTemplateId: 't2' }),
    ];
    const result = buildFanoutPlans(
      [
        row({ date: '2026-06-01', templateId: undefined, group: 'A' }), // b1, b2에게 복제 (2건)
        row({ date: '2026-06-02', templateId: 't1', group: 'A' }),      // t1을 쓰는 b1에게만 배정 (1건)
      ],
      matchings,
      activities,
    );
    
    expect(result).toHaveLength(3);
    expect(result[0].date).toBe('2026-06-01');
    expect(result[0].beneficiaryId).toBe('b1');
    expect(result[1].date).toBe('2026-06-01');
    expect(result[1].beneficiaryId).toBe('b2');
    expect(result[2].date).toBe('2026-06-02');
    expect(result[2].beneficiaryId).toBe('b1');
  });

  it('빈 입력은 빈 배열을 반환한다', () => {
    expect(buildFanoutPlans([], [], [])).toEqual([]);
  });
});
