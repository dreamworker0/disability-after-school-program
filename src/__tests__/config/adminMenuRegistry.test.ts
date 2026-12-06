import { describe, it, expect } from 'vitest';
import {
  ADMIN_MENU_REGISTRY,
  ADMIN_MENU_GROUPS,
  ADMIN_MENU_BY_KEY,
} from '../../config/adminMenuRegistry';

describe('adminMenuRegistry — 메뉴 그룹 정합성', () => {
  it('모든 그룹 키는 레지스트리에 존재하는 메뉴를 가리킨다', () => {
    const registryKeys = new Set(ADMIN_MENU_REGISTRY.map(m => m.key));
    const unknown = ADMIN_MENU_GROUPS.flatMap(g => g.keys).filter(k => !registryKeys.has(k));
    expect(unknown).toEqual([]);
  });

  it('모든 레지스트리 메뉴는 정확히 하나의 그룹에 속한다 (고아/중복 없음)', () => {
    const groupedKeys = ADMIN_MENU_GROUPS.flatMap(g => g.keys);

    // 고아: 어느 그룹에도 없는 메뉴 → 사이드바에서 "기타"로 빠지므로 방지
    const grouped = new Set(groupedKeys);
    const orphans = ADMIN_MENU_REGISTRY.map(m => m.key).filter(k => !grouped.has(k));
    expect(orphans).toEqual([]);

    // 중복: 한 메뉴가 두 그룹에 동시에 들어가면 사이드바에 두 번 노출
    const seen = new Set<string>();
    const duplicates = groupedKeys.filter(k => (seen.has(k) ? true : (seen.add(k), false)));
    expect(duplicates).toEqual([]);
  });

  it('레지스트리 메뉴 key 는 서로 중복되지 않는다', () => {
    const keys = ADMIN_MENU_REGISTRY.map(m => m.key);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('ADMIN_MENU_BY_KEY 는 모든 메뉴를 key 로 색인한다', () => {
    expect(Object.keys(ADMIN_MENU_BY_KEY).length).toBe(ADMIN_MENU_REGISTRY.length);
    for (const m of ADMIN_MENU_REGISTRY) {
      expect(ADMIN_MENU_BY_KEY[m.key]).toBe(m);
    }
  });

  it('모든 메뉴는 /admin 하위 절대경로(to)를 가진다', () => {
    for (const m of ADMIN_MENU_REGISTRY) {
      expect(m.to.startsWith('/admin/')).toBe(true);
    }
  });
});
