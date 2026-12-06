import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import {
  getMonth,
  setMonth,
  removeIds,
  removeIdEverywhere,
  dropMonths,
  SCHEMA_VERSION,
  __setMonthCacheBackendForTests,
  type MonthCacheBackend,
  type MonthCacheEntry,
} from '../../lib/monthCache';

const COL = 'activityPlans';
const ORG = 'org-1';
const YM = '2026-06';

// jsdom에는 IndexedDB가 없을 수 있으므로 인메모리 백엔드를 주입해 검증한다
function createMemoryBackend(): MonthCacheBackend & { store: Map<string, unknown> } {
  const store = new Map<string, unknown>();
  return {
    store,
    get: async (key) => store.get(key),
    set: async (key, value) => { store.set(key, value); },
    delete: async (key) => { store.delete(key); },
    keys: async () => [...store.keys()],
  };
}

function entry(docs: unknown[], overrides: Partial<MonthCacheEntry> = {}): MonthCacheEntry {
  return {
    docs,
    watermark: 1000,
    lastFullSyncAt: 2000,
    schemaVersion: SCHEMA_VERSION,
    ...overrides,
  };
}

let backend: ReturnType<typeof createMemoryBackend>;

beforeEach(() => {
  backend = createMemoryBackend();
  __setMonthCacheBackendForTests(backend);
});

afterEach(() => {
  // 다음 테스트 파일이 지연 초기화 경로를 타지 않도록 명시적으로 비활성화
  __setMonthCacheBackendForTests(null);
});

describe('monthCache', () => {
  it('setMonth 후 getMonth 로 같은 엔트리를 돌려받는다', async () => {
    const e = entry([{ id: 'p1', date: '2026-06-01' }]);
    await setMonth(COL, ORG, YM, e);

    const got = await getMonth(COL, ORG, YM);
    expect(got).toEqual(e);
  });

  it('없는 월은 null 을 돌려준다', async () => {
    expect(await getMonth(COL, ORG, '2026-01')).toBeNull();
  });

  it('schemaVersion 이 다르면 캐시 미스(null)로 취급한다', async () => {
    await setMonth(COL, ORG, YM, entry([], { schemaVersion: SCHEMA_VERSION + 1 }));
    expect(await getMonth(COL, ORG, YM)).toBeNull();
  });

  it('엔트리 골격이 깨져 있으면 null 을 돌려준다', async () => {
    backend.store.set(`${COL}|${ORG}|${YM}`, { docs: 'not-an-array', watermark: 1 });
    expect(await getMonth(COL, ORG, YM)).toBeNull();
  });

  describe('removeIds', () => {
    it('지정한 id 의 문서만 제거하고 나머지는 보존한다', async () => {
      await setMonth(COL, ORG, YM, entry([
        { id: 'p1', date: '2026-06-01' },
        { id: 'p2', date: '2026-06-02' },
        { id: 'p3', date: '2026-06-03' },
      ]));

      await removeIds(COL, ORG, YM, ['p1', 'p3']);

      const got = await getMonth(COL, ORG, YM);
      expect(got?.docs).toEqual([{ id: 'p2', date: '2026-06-02' }]);
      // 워터마크 등 메타데이터는 유지
      expect(got?.watermark).toBe(1000);
      expect(got?.lastFullSyncAt).toBe(2000);
    });

    it('엔트리가 없으면 조용히 no-op 한다', async () => {
      await expect(removeIds(COL, ORG, '2026-02', ['p1'])).resolves.toBeUndefined();
    });

    it('빈 id 배열이면 백엔드를 건드리지 않는다', async () => {
      await setMonth(COL, ORG, YM, entry([{ id: 'p1', date: '2026-06-01' }]));
      await removeIds(COL, ORG, YM, []);
      expect((await getMonth(COL, ORG, YM))?.docs).toHaveLength(1);
    });
  });

  describe('removeIdEverywhere', () => {
    it('같은 컬렉션의 모든 캐시 월에서 해당 id 를 제거한다', async () => {
      await setMonth(COL, ORG, '2026-05', entry([{ id: 'p1', date: '2026-05-30' }, { id: 'p2', date: '2026-05-31' }]));
      await setMonth(COL, ORG, '2026-06', entry([{ id: 'p1', date: '2026-06-01' }]));
      // 다른 조직의 캐시 월에서도 제거된다 (orgId 를 모르는 id 단독 삭제이므로)
      await setMonth(COL, 'org-2', '2026-06', entry([{ id: 'p1', date: '2026-06-01' }]));

      await removeIdEverywhere(COL, 'p1');

      expect((await getMonth(COL, ORG, '2026-05'))?.docs).toEqual([{ id: 'p2', date: '2026-05-31' }]);
      expect((await getMonth(COL, ORG, '2026-06'))?.docs).toEqual([]);
      expect((await getMonth(COL, 'org-2', '2026-06'))?.docs).toEqual([]);
    });

    it('다른 컬렉션의 캐시는 건드리지 않는다', async () => {
      await setMonth('activityRecords', ORG, YM, entry([{ id: 'p1', date: '2026-06-01' }]));

      await removeIdEverywhere(COL, 'p1');

      expect((await getMonth('activityRecords', ORG, YM))?.docs).toHaveLength(1);
    });
  });

  describe('dropMonths', () => {
    it('지정한 월 엔트리들만 통째로 폐기한다', async () => {
      await setMonth(COL, ORG, '2026-05', entry([{ id: 'a', date: '2026-05-01' }]));
      await setMonth(COL, ORG, '2026-06', entry([{ id: 'b', date: '2026-06-01' }]));
      await setMonth(COL, ORG, '2026-07', entry([{ id: 'c', date: '2026-07-01' }]));

      await dropMonths(COL, ORG, ['2026-05', '2026-07']);

      expect(await getMonth(COL, ORG, '2026-05')).toBeNull();
      expect(await getMonth(COL, ORG, '2026-06')).not.toBeNull();
      expect(await getMonth(COL, ORG, '2026-07')).toBeNull();
    });
  });

  describe('IndexedDB 사용 불가 환경 (백엔드 null)', () => {
    beforeEach(() => {
      __setMonthCacheBackendForTests(null);
    });

    it('모든 연산이 throw 없이 no-op 한다 (getMonth 는 null)', async () => {
      await expect(setMonth(COL, ORG, YM, entry([]))).resolves.toBeUndefined();
      await expect(getMonth(COL, ORG, YM)).resolves.toBeNull();
      await expect(removeIds(COL, ORG, YM, ['p1'])).resolves.toBeUndefined();
      await expect(removeIdEverywhere(COL, 'p1')).resolves.toBeUndefined();
      await expect(dropMonths(COL, ORG, [YM])).resolves.toBeUndefined();
    });
  });

  describe('백엔드가 에러를 던지는 환경', () => {
    it('getMonth 는 null, 나머지는 throw 없이 no-op 한다', async () => {
      const failing: MonthCacheBackend = {
        get: async () => { throw new Error('boom'); },
        set: async () => { throw new Error('boom'); },
        delete: async () => { throw new Error('boom'); },
        keys: async () => { throw new Error('boom'); },
      };
      __setMonthCacheBackendForTests(failing);

      await expect(getMonth(COL, ORG, YM)).resolves.toBeNull();
      await expect(setMonth(COL, ORG, YM, entry([]))).resolves.toBeUndefined();
      await expect(removeIds(COL, ORG, YM, ['p1'])).resolves.toBeUndefined();
      await expect(removeIdEverywhere(COL, 'p1')).resolves.toBeUndefined();
      await expect(dropMonths(COL, ORG, [YM])).resolves.toBeUndefined();
    });
  });
});
