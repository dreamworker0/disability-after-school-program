import { describe, it, expect } from 'vitest';
import { getBeneficiaryHoursForMonth } from '../../lib/beneficiaryUtils';
import type { Beneficiary } from '../../types/beneficiary';

describe('getBeneficiaryHoursForMonth', () => {
  const mockBaseBeneficiary: Beneficiary = {
    id: 'test-user',
    orgId: 'test-org',
    name: '홍길동',
    birthDate: '1990-01-01',
    gender: '남',
    allottedHours: 132,
    cityHours: null,
    disabilityType: '지적',
    isActive: true,
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
    history: []
  };

  it('히스토리가 없을 때 기본 필드 값을 Fallback으로 올바르게 반환해야 한다', () => {
    const beneficiary: Beneficiary = {
      ...mockBaseBeneficiary,
      allottedHours: 176,
      cityHours: 44,
      isActive: false,
      history: []
    };

    const result = getBeneficiaryHoursForMonth(beneficiary, '2026-03');
    expect(result).toEqual({
      allottedHours: 176,
      cityHours: 44,
      cityGroupType: null,
      isActive: false
    });
  });

  it('단일 히스토리가 존재할 때, 해당 월 혹은 그 이후 조회 시 이력 정보를 정상 반영해야 한다', () => {
    const beneficiary: Beneficiary = {
      ...mockBaseBeneficiary,
      history: [
        {
          appliedYearMonth: '2026-03',
          allottedHours: 176,
          cityHours: 44,
          isActive: true,
          updatedAt: '2026-03-01T10:00:00Z',
          reason: '3월 등급 변경'
        }
      ]
    };

    // 1) 3월 조회 시 히스토리 반영되어야 함
    const resultMarch = getBeneficiaryHoursForMonth(beneficiary, '2026-03');
    expect(resultMarch).toEqual({
      allottedHours: 176,
      cityHours: 44,
      cityGroupType: null,
      isActive: true
    });

    // 2) 4월 조회 시 히스토리 반영되어야 함
    const resultApril = getBeneficiaryHoursForMonth(beneficiary, '2026-04');
    expect(resultApril).toEqual({
      allottedHours: 176,
      cityHours: 44,
      cityGroupType: null,
      isActive: true
    });
  });

  it('조회하는 월보다 미래 시점의 히스토리만 있을 때 기본 필드 값을 반환해야 한다', () => {
    const beneficiary: Beneficiary = {
      ...mockBaseBeneficiary,
      allottedHours: 132,
      cityHours: null,
      history: [
        {
          appliedYearMonth: '2026-05',
          allottedHours: 176,
          cityHours: 44,
          isActive: true,
          updatedAt: '2026-05-01T10:00:00Z',
          reason: '미래 변경 예정'
        }
      ]
    };

    // 5월 이전인 3월 조회 시 기본값 반환해야 함
    const result = getBeneficiaryHoursForMonth(beneficiary, '2026-03');
    expect(result).toEqual({
      allottedHours: 132,
      cityHours: null,
      cityGroupType: null,
      isActive: true
    });
  });

  it('여러 개의 히스토리가 섞여 있을 때, 조회 대상 월 기준 가장 유효한 최근 이력을 찾아야 한다', () => {
    const beneficiary: Beneficiary = {
      ...mockBaseBeneficiary,
      history: [
        {
          appliedYearMonth: '2026-02',
          allottedHours: 132,
          cityHours: 20,
          isActive: true,
          updatedAt: '2026-02-01T10:00:00Z',
          reason: '최초 적용'
        },
        {
          appliedYearMonth: '2026-05',
          allottedHours: 176,
          cityHours: 44,
          isActive: true,
          updatedAt: '2026-05-01T10:00:00Z',
          reason: '5월 등급 상승'
        },
        {
          appliedYearMonth: '2026-08',
          allottedHours: 132,
          cityHours: null,
          isActive: false,
          updatedAt: '2026-08-01T10:00:00Z',
          reason: '8월 일시 중단'
        }
      ]
    };

    // 1) 2026-01 조회 -> 이력 없음 -> 기본값 Fallback
    const resJan = getBeneficiaryHoursForMonth(beneficiary, '2026-01');
    expect(resJan.allottedHours).toBe(132);

    // 2) 2026-03 조회 -> 2월 이력 적용
    const resMar = getBeneficiaryHoursForMonth(beneficiary, '2026-03');
    expect(resMar.allottedHours).toBe(132);
    expect(resMar.cityHours).toBe(20);

    // 3) 2026-06 조회 -> 5월 이력 적용
    const resJun = getBeneficiaryHoursForMonth(beneficiary, '2026-06');
    expect(resJun.allottedHours).toBe(176);
    expect(resJun.cityHours).toBe(44);

    // 4) 2026-09 조회 -> 8월 이력 적용
    const resSep = getBeneficiaryHoursForMonth(beneficiary, '2026-09');
    expect(resSep.allottedHours).toBe(132);
    expect(resSep.cityHours).toBeNull();
    expect(resSep.isActive).toBe(false);
  });

  it('동일한 적용월에 여러 개의 조작 내역이 존재하면, updatedAt이 가장 최신인 것을 적용해야 한다', () => {
    const beneficiary: Beneficiary = {
      ...mockBaseBeneficiary,
      history: [
        {
          appliedYearMonth: '2026-05',
          allottedHours: 132,
          cityHours: null,
          isActive: true,
          updatedAt: '2026-05-01T09:00:00Z',
          reason: '5월 오전 변경'
        },
        {
          appliedYearMonth: '2026-05',
          allottedHours: 176,
          cityHours: 44,
          isActive: true,
          updatedAt: '2026-05-01T15:00:00Z',
          reason: '5월 오후 변경 (최종)'
        }
      ]
    };

    const result = getBeneficiaryHoursForMonth(beneficiary, '2026-05');
    expect(result).toEqual({
      allottedHours: 176,
      cityHours: 44,
      cityGroupType: null,
      isActive: true
    });
  });

  it('이력에 시비 그룹형태가 있으면 cityGroupType을 함께 반환해야 한다', () => {
    const beneficiary: Beneficiary = {
      ...mockBaseBeneficiary,
      history: [
        {
          appliedYearMonth: '2026-04',
          allottedHours: 132,
          cityHours: 44,
          cityGroupType: '2인',
          isActive: true,
          updatedAt: '2026-04-01T10:00:00Z',
          reason: '시비 그룹형태 지정'
        }
      ]
    };

    const result = getBeneficiaryHoursForMonth(beneficiary, '2026-04');
    expect(result.cityGroupType).toBe('2인');
    expect(result.cityHours).toBe(44);
  });
});
