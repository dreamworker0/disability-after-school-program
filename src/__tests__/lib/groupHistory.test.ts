import { describe, it, expect } from 'vitest';
import { getGroupsForYearMonth } from '../../lib/groupHistory';
import type { Organization } from '../../types/organization';

// getGroupsForYearMonth 는 org.groupHistory 와 org.beneficiaryGroups 두 필드만 읽으므로
// 테스트에서는 해당 필드만 가진 최소 객체를 Organization 으로 캐스팅해 사용한다.
function makeOrg(fields: Partial<Organization>): Organization {
  return fields as Organization;
}

describe('getGroupsForYearMonth', () => {
  it('org 가 null 이면 빈 배열을 반환한다', () => {
    expect(getGroupsForYearMonth(null, '2026-05')).toEqual([]);
  });

  it('org 가 undefined 이면 빈 배열을 반환한다', () => {
    expect(getGroupsForYearMonth(undefined, '2026-05')).toEqual([]);
  });

  it('groupHistory 가 없으면 beneficiaryGroups 로 폴백한다', () => {
    const org = makeOrg({ beneficiaryGroups: ['A반', 'B반'] });
    expect(getGroupsForYearMonth(org, '2026-05')).toEqual(['A반', 'B반']);
  });

  it('groupHistory 와 beneficiaryGroups 둘 다 없으면 빈 배열을 반환한다', () => {
    const org = makeOrg({});
    expect(getGroupsForYearMonth(org, '2026-05')).toEqual([]);
  });

  it('groupHistory 가 빈 배열이면 beneficiaryGroups 로 폴백한다', () => {
    const org = makeOrg({ groupHistory: [], beneficiaryGroups: ['기본반'] });
    expect(getGroupsForYearMonth(org, '2026-05')).toEqual(['기본반']);
  });

  it('대상 월 이하 이력 중 가장 최근 이력의 groups 를 반환한다', () => {
    const org = makeOrg({
      groupHistory: [
        { yearMonth: '2026-01', groups: ['1월반'] },
        { yearMonth: '2026-03', groups: ['3월반'] },
        { yearMonth: '2026-02', groups: ['2월반'] },
      ],
      beneficiaryGroups: ['폴백반'],
    });
    // 2026-05 기준 가장 최근 과거 이력은 2026-03
    expect(getGroupsForYearMonth(org, '2026-05')).toEqual(['3월반']);
  });

  it('대상 월과 정확히 같은 이력도 포함한다(<= 경계)', () => {
    const org = makeOrg({
      groupHistory: [
        { yearMonth: '2026-03', groups: ['3월반'] },
        { yearMonth: '2026-05', groups: ['5월반'] },
      ],
    });
    expect(getGroupsForYearMonth(org, '2026-05')).toEqual(['5월반']);
  });

  it('미래 이력은 무시하고 그 이하의 최신 이력을 선택한다', () => {
    const org = makeOrg({
      groupHistory: [
        { yearMonth: '2026-02', groups: ['2월반'] },
        { yearMonth: '2026-09', groups: ['9월반(미래)'] },
      ],
    });
    expect(getGroupsForYearMonth(org, '2026-05')).toEqual(['2월반']);
  });

  it('모든 이력이 미래면 beneficiaryGroups 로 폴백한다', () => {
    const org = makeOrg({
      groupHistory: [
        { yearMonth: '2026-09', groups: ['9월반'] },
        { yearMonth: '2026-12', groups: ['12월반'] },
      ],
      beneficiaryGroups: ['폴백반'],
    });
    expect(getGroupsForYearMonth(org, '2026-05')).toEqual(['폴백반']);
  });

  it('모든 이력이 미래이고 beneficiaryGroups 도 없으면 빈 배열을 반환한다', () => {
    const org = makeOrg({
      groupHistory: [{ yearMonth: '2026-09', groups: ['9월반'] }],
    });
    expect(getGroupsForYearMonth(org, '2026-05')).toEqual([]);
  });

  it('입력 groupHistory 배열의 원본 순서를 변형하지 않는다', () => {
    const groupHistory = [
      { yearMonth: '2026-01', groups: ['1월반'] },
      { yearMonth: '2026-03', groups: ['3월반'] },
      { yearMonth: '2026-02', groups: ['2월반'] },
    ];
    const org = makeOrg({ groupHistory });
    getGroupsForYearMonth(org, '2026-05');
    // 함수 내부 정렬이 원본 배열을 뒤섞지 않아야 한다
    expect(groupHistory.map(h => h.yearMonth)).toEqual(['2026-01', '2026-03', '2026-02']);
  });
});
