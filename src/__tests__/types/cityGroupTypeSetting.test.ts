/**
 * 시비 그룹형태(단가) 이력 선정 로직 단위 테스트.
 *
 * 검증 포인트:
 *  - effectiveFrom <= ym 중 가장 최근 설정을 고른다(cityHoursSettings/paymentThresholdSettings 와 동일 규칙)
 *  - 매년 단가 상승: 새 적용월 이력이 그 달부터 적용된다
 *  - getGroupTypeRate 는 그룹형태 이름(label)으로 단가를 조회하며, 없으면 null
 */
import { describe, it, expect } from 'vitest';
import {
  getApplicableGroupTypeSetting,
  getApplicableGroupTypes,
  getGroupTypeRate,
  type CityGroupTypeSetting,
} from '../../types/cityGroupTypeSetting';

const s = (id: string, effectiveFrom: string, groupTypes: { label: string; unitPrice: number }[]): CityGroupTypeSetting => ({
  id,
  effectiveFrom,
  groupTypes,
});

// 일부러 effectiveFrom 내림차순(저장 조회 순서)으로 둔다. 26/27년 단가 상승 시나리오.
const settings: CityGroupTypeSetting[] = [
  s('y27', '2027-01', [{ label: '2인', unitPrice: 18000 }, { label: '3인', unitPrice: 14400 }, { label: '집중서비스-1인', unitPrice: 27000 }]),
  s('y26', '2026-01', [{ label: '2인', unitPrice: 17270 }, { label: '3인', unitPrice: 13820 }, { label: '집중서비스-1인', unitPrice: 25910 }]),
];

describe('getApplicableGroupTypeSetting — 효력월 기준 선정', () => {
  it('해당 월 이하의 가장 최근 설정을 고른다', () => {
    expect(getApplicableGroupTypeSetting(settings, '2026-07')?.id).toBe('y26');
    expect(getApplicableGroupTypeSetting(settings, '2027-01')?.id).toBe('y27');
    expect(getApplicableGroupTypeSetting(settings, '2026-12')?.id).toBe('y26');
  });

  it('적용 가능한 이력이 없으면 null', () => {
    expect(getApplicableGroupTypeSetting(settings, '2025-12')).toBeNull();
    expect(getApplicableGroupTypeSetting([], '2026-06')).toBeNull();
  });
});

describe('getApplicableGroupTypes — 해당 월 그룹형태 목록', () => {
  it('적용 설정의 그룹형태 목록을 반환한다', () => {
    expect(getApplicableGroupTypes(settings, '2026-06').map(g => g.label)).toEqual(['2인', '3인', '집중서비스-1인']);
  });

  it('적용 설정이 없으면 빈 배열', () => {
    expect(getApplicableGroupTypes(settings, '2025-01')).toEqual([]);
  });
});

describe('getGroupTypeRate — 그룹형태 이름으로 단가 조회', () => {
  it('26년 단가를 이름으로 조회한다', () => {
    expect(getGroupTypeRate(settings, '2026-06', '2인')).toBe(17270);
    expect(getGroupTypeRate(settings, '2026-06', '3인')).toBe(13820);
    expect(getGroupTypeRate(settings, '2026-06', '집중서비스-1인')).toBe(25910);
  });

  it('27년부터는 상승한 단가를 반환한다 (매년 상승)', () => {
    expect(getGroupTypeRate(settings, '2027-03', '2인')).toBe(18000);
    expect(getGroupTypeRate(settings, '2027-03', '집중서비스-1인')).toBe(27000);
  });

  it('매칭되는 그룹형태 이름이 없으면 null', () => {
    expect(getGroupTypeRate(settings, '2026-06', '4인')).toBeNull();
    expect(getGroupTypeRate(settings, '2026-06', '')).toBeNull();
    expect(getGroupTypeRate(settings, '2025-01', '2인')).toBeNull(); // 적용 이력 없음
  });
});
