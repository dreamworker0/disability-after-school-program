/**
 * aggregateCitySettlement — 당사자별 시비 누적 정산 단위 테스트.
 *
 * 산정 규칙(사용자 확정):
 *  - 시비 시간 = max(0, 실제 활동기록 총시간 − 국비 배정시간)
 *  - 시비 금액 = 시비 시간 × 그룹형태 시간당 단가
 *
 * 검증 포인트:
 *  - 국비 배정시간 초과분만 시비로 계산
 *  - 그룹형태 미지정 당사자는 제외
 *  - 초과분이 없으면(활동 ≤ 국비) 제외
 *  - 단가 미설정 그룹형태는 금액 0 (행은 표시)
 *  - 시비 금액 내림차순 정렬
 *  - 이력(history)의 그룹형태/배정시간이 우선 적용
 */
import { describe, it, expect } from 'vitest';
import { aggregateCitySettlement } from '../../../hooks/monthlyActivityReport/monthlyReportCalculations';
import type { Beneficiary } from '../../../types/beneficiary';
import type { CityGroupTypeSetting } from '../../../types/cityGroupTypeSetting';

function ben(partial: Partial<Beneficiary> & { name: string }): Beneficiary {
  return {
    id: partial.id ?? partial.name,
    orgId: 'org1',
    name: partial.name,
    birthDate: '1990-01-01',
    gender: '남',
    allottedHours: partial.allottedHours ?? 132,
    cityHours: partial.cityHours ?? null,
    cityGroupType: partial.cityGroupType ?? null,
    disabilityType: '지적',
    isActive: partial.isActive ?? true,
    history: partial.history ?? [],
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
  };
}

const groupTypeSettings: CityGroupTypeSetting[] = [
  {
    id: 'y26',
    effectiveFrom: '2026-01',
    groupTypes: [
      { label: '2인', unitPrice: 17270 },
      { label: '3인', unitPrice: 13820 },
      { label: '집중서비스-1인', unitPrice: 25910 },
    ],
  },
];

const YM = '2026-06';

describe('aggregateCitySettlement', () => {
  it('국비 초과분 × 단가로 시비 금액을 계산한다', () => {
    const beneficiaries = [ben({ name: '홍길동', allottedHours: 132, cityGroupType: '2인' })];
    const activity = new Map([['홍길동', 150]]); // 초과 18h
    const result = aggregateCitySettlement(beneficiaries, activity, groupTypeSettings, YM);
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({
      beneficiaryName: '홍길동',
      groupType: '2인',
      cityHours: 18,
      unitPrice: 17270,
      amount: 18 * 17270, // 310860
    });
  });

  it('활동이 국비 배정시간 이하이면 제외한다', () => {
    const beneficiaries = [ben({ name: '김철수', allottedHours: 132, cityGroupType: '3인' })];
    const activity = new Map([['김철수', 132]]);
    expect(aggregateCitySettlement(beneficiaries, activity, groupTypeSettings, YM)).toHaveLength(0);
  });

  it('시비 그룹형태가 지정되지 않은 당사자는 제외한다', () => {
    const beneficiaries = [ben({ name: '이영희', allottedHours: 132, cityGroupType: null })];
    const activity = new Map([['이영희', 200]]);
    expect(aggregateCitySettlement(beneficiaries, activity, groupTypeSettings, YM)).toHaveLength(0);
  });

  it('단가 미설정 그룹형태는 금액 0으로 표시한다(행 유지)', () => {
    const beneficiaries = [ben({ name: '박민수', allottedHours: 132, cityGroupType: '4인' })];
    const activity = new Map([['박민수', 150]]);
    const result = aggregateCitySettlement(beneficiaries, activity, groupTypeSettings, YM);
    expect(result).toHaveLength(1);
    expect(result[0].unitPrice).toBe(0);
    expect(result[0].amount).toBe(0);
    expect(result[0].cityHours).toBe(18);
  });

  it('시비 금액 내림차순으로 정렬한다', () => {
    const beneficiaries = [
      ben({ name: '적음', allottedHours: 132, cityGroupType: '3인' }), // 10h × 13820
      ben({ name: '많음', allottedHours: 132, cityGroupType: '집중서비스-1인' }), // 20h × 25910
    ];
    const activity = new Map([
      ['적음', 142],
      ['많음', 152],
    ]);
    const result = aggregateCitySettlement(beneficiaries, activity, groupTypeSettings, YM);
    expect(result.map(r => r.beneficiaryName)).toEqual(['많음', '적음']);
  });

  it('활동시간 맵과 고유 id 로 매칭한다', () => {
    const beneficiaries = [ben({ id: 'id-123', name: '홍길동', allottedHours: 132, cityGroupType: '2인' })];
    const activity = new Map([['id-123', 140]]); // id 키
    const result = aggregateCitySettlement(beneficiaries, activity, groupTypeSettings, YM);
    expect(result).toHaveLength(1);
    expect(result[0].beneficiaryId).toBe('id-123');
    expect(result[0].cityHours).toBe(8);
  });

  it('동명이인은 고유 id 로 분리 집계한다(이름 매칭 시 발생하던 합산 오정산 방지)', () => {
    const beneficiaries = [
      ben({ id: 'id-a', name: '김동명', allottedHours: 132, cityGroupType: '2인' }),
      ben({ id: 'id-b', name: '김동명', allottedHours: 132, cityGroupType: '3인' }),
    ];
    // 같은 이름이지만 활동시간·그룹형태가 다른 두 사람
    const activity = new Map([
      ['id-a', 150], // 초과 18h × 17270
      ['id-b', 142], // 초과 10h × 13820
    ]);
    const result = aggregateCitySettlement(beneficiaries, activity, groupTypeSettings, YM);
    expect(result).toHaveLength(2);
    const a = result.find(r => r.beneficiaryId === 'id-a')!;
    const b = result.find(r => r.beneficiaryId === 'id-b')!;
    expect(a.cityHours).toBe(18);
    expect(a.amount).toBe(18 * 17270);
    expect(b.cityHours).toBe(10);
    expect(b.amount).toBe(10 * 13820);
  });

  it('이력의 그룹형태/배정시간이 해당 월에 우선 적용된다', () => {
    const beneficiaries = [
      ben({
        name: '변경',
        allottedHours: 132,
        cityGroupType: '2인',
        history: [
          { appliedYearMonth: '2026-05', allottedHours: 176, cityGroupType: '3인', cityHours: 44, isActive: true, updatedAt: '2026-05-01', reason: '변경' },
        ],
      }),
    ];
    const activity = new Map([['변경', 200]]); // 초과 24h (176 기준)
    const result = aggregateCitySettlement(beneficiaries, activity, groupTypeSettings, YM);
    expect(result[0].groupType).toBe('3인');
    expect(result[0].cityHours).toBe(24);
    expect(result[0].unitPrice).toBe(13820);
  });
});
