import { describe, it, expect, vi, beforeEach } from 'vitest';
import { localCache } from '../../lib/localCache';

describe('localCache', () => {
  beforeEach(() => {
    localCache.clear();
  });

  it('TTL 내에는 캐시를 반환하고 fetcher를 재호출하지 않는다', async () => {
    const fetcher = vi.fn().mockResolvedValue('value');
    const a = await localCache.getOrFetch('k', fetcher, 60000);
    const b = await localCache.getOrFetch('k', fetcher, 60000);
    expect(a).toBe('value');
    expect(b).toBe('value');
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  describe('subscribe / 무효화 통지', () => {
    it('invalidatePrefix 시 동일 prefix 구독자에게 통지한다', () => {
      const cb = vi.fn();
      localCache.subscribe('dailyPlanTemplates_org1', cb);
      localCache.invalidatePrefix('dailyPlanTemplates_org1');
      expect(cb).toHaveBeenCalledTimes(1);
    });

    it('한쪽이 다른 쪽의 접두사이면 겹치는 것으로 보고 통지한다', () => {
      const broad = vi.fn();
      const narrow = vi.fn();
      // 넓은 구독: 무효화 key가 이 prefix로 시작
      localCache.subscribe('dailyPlanTemplates_', broad);
      // 정확 일치 구독
      localCache.subscribe('dailyPlanTemplates_org1', narrow);
      localCache.invalidate('dailyPlanTemplates_org1');
      expect(broad).toHaveBeenCalledTimes(1);
      expect(narrow).toHaveBeenCalledTimes(1);
    });

    it('관계없는 prefix 구독자에게는 통지하지 않는다', () => {
      const cb = vi.fn();
      localCache.subscribe('beneficiaries_org1', cb);
      localCache.invalidatePrefix('dailyPlanTemplates_org1');
      expect(cb).not.toHaveBeenCalled();
    });

    it('구독 해제 후에는 통지하지 않는다', () => {
      const cb = vi.fn();
      const unsub = localCache.subscribe('dailyPlanTemplates_org1', cb);
      unsub();
      localCache.invalidatePrefix('dailyPlanTemplates_org1');
      expect(cb).not.toHaveBeenCalled();
    });

    it('clear()는 모든 구독자에게 통지한다', () => {
      const cb1 = vi.fn();
      const cb2 = vi.fn();
      localCache.subscribe('a_', cb1);
      localCache.subscribe('b_', cb2);
      localCache.clear();
      expect(cb1).toHaveBeenCalledTimes(1);
      expect(cb2).toHaveBeenCalledTimes(1);
    });
  });
});
