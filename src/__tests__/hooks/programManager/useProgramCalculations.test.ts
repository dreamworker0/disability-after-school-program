import { describe, it, expect } from 'vitest';
import { renderHook } from '@testing-library/react';
import { useProgramCalculations } from '../../../hooks/programManager/useProgramCalculations';
import type { Program } from '../../../types/program';

const makeProgram = (over: Partial<Program>): Program => ({
  id: over.id ?? Math.random().toString(36).slice(2),
  orgId: 'org1',
  subCategory: '요가',
  midCategory: '',
  mainCategory: '내부',
  isActive: true,
  createdAt: '',
  ...over,
});

// 대분류 2종(내부/외부) × 활성/비활성 혼합
const programs: Program[] = [
  makeProgram({ id: '1', subCategory: '건강체조', mainCategory: '내부', isActive: true }),
  makeProgram({ id: '2', subCategory: '요가', mainCategory: '내부', isActive: false }),
  makeProgram({ id: '3', subCategory: '가죽공예', mainCategory: '외부', isActive: true }),
  makeProgram({ id: '4', subCategory: '도트아트', mainCategory: '외부', isActive: false }),
  makeProgram({ id: '5', subCategory: '라인댄스', mainCategory: '내부', isActive: true }),
];

describe('useProgramCalculations — 활성/비활성 필터', () => {
  it("statusFilter='all'이면 검색 결과 전체를 반환한다", () => {
    const { result } = renderHook(() => useProgramCalculations(programs, '', 'all'));
    expect(result.current.filteredPrograms).toHaveLength(5);
  });

  it("statusFilter='active'이면 활성만, 'inactive'이면 비활성만 반환한다", () => {
    const active = renderHook(() => useProgramCalculations(programs, '', 'active'));
    expect(active.result.current.filteredPrograms.map(p => p.id).sort()).toEqual(['1', '3', '5']);
    expect(active.result.current.filteredPrograms.every(p => p.isActive)).toBe(true);

    const inactive = renderHook(() => useProgramCalculations(programs, '', 'inactive'));
    expect(inactive.result.current.filteredPrograms.map(p => p.id).sort()).toEqual(['2', '4']);
    expect(inactive.result.current.filteredPrograms.every(p => !p.isActive)).toBe(true);
  });

  it('counts는 검색어만 반영하고 statusFilter와 무관하게 각 상태 개수를 유지한다', () => {
    const all = renderHook(() => useProgramCalculations(programs, '', 'all'));
    const inactive = renderHook(() => useProgramCalculations(programs, '', 'inactive'));

    const expected = { all: 5, active: 3, inactive: 2 };
    expect(all.result.current.counts).toEqual(expected);
    // 필터를 비활성으로 바꿔도 counts는 동일해야 함(탭 배지가 흔들리지 않도록)
    expect(inactive.result.current.counts).toEqual(expected);
  });

  it('grouped는 필터 적용 후 기준으로 계산되며 빈 그룹은 제외된다', () => {
    // 비활성: id 2(내부), 4(외부) → 두 그룹 각각 1개
    const { result } = renderHook(() => useProgramCalculations(programs, '', 'inactive'));
    const grouped = result.current.grouped;
    expect(grouped.map(g => g.category)).toEqual(['내부', '외부']);
    expect(grouped.every(g => g.items.length === 1)).toBe(true);

    // 활성 3건 중 외부는 1건(id 3), 내부는 2건(id 1,5)
    const active = renderHook(() => useProgramCalculations(programs, '', 'active'));
    const activeGrouped = active.result.current.grouped;
    expect(activeGrouped.find(g => g.category === '내부')?.items).toHaveLength(2);
    expect(activeGrouped.find(g => g.category === '외부')?.items).toHaveLength(1);
  });

  it('검색어 + 상태 필터를 함께 적용한다', () => {
    // '내부' 검색 → id 1,2,5 / 그 중 비활성은 id 2만
    const { result } = renderHook(() => useProgramCalculations(programs, '내부', 'inactive'));
    expect(result.current.filteredPrograms.map(p => p.id)).toEqual(['2']);
    // counts는 '내부' 검색 결과(3건) 기준
    expect(result.current.counts).toEqual({ all: 3, active: 2, inactive: 1 });
  });
});
