import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { z } from 'zod';

// === firebase/firestore Mock (저장소 컨벤션: 최상단 vi.fn + 팩토리 위임) ===
const mockGetDocs = vi.fn();
const mockGetCountFromServer = vi.fn();

interface FakeQuery { type: 'query'; args: unknown[] }
interface FakeWhere { type: 'where'; field: string; op: string; value: unknown }

vi.mock('firebase/firestore', () => ({
  collection: (_db: unknown, col: string) => ({ type: 'collection', col }),
  query: (...args: unknown[]): FakeQuery => ({ type: 'query', args }),
  where: (field: string, op: string, value: unknown): FakeWhere => ({ type: 'where', field, op, value }),
  orderBy: (field: string) => ({ type: 'orderBy', field }),
  getDocs: (...args: unknown[]) => mockGetDocs(...args),
  getCountFromServer: (...args: unknown[]) => mockGetCountFromServer(...args),
  Timestamp: {
    fromMillis: (ms: number) => ({ type: 'timestamp', ms, toMillis: () => ms }),
  },
}));

vi.mock('../../lib/firebase', () => ({ db: {} }));

const mockLoggerError = vi.fn();
const mockLoggerWarn = vi.fn();
vi.mock('../../lib/logger', () => ({
  logger: {
    error: (...args: unknown[]) => mockLoggerError(...args),
    warn: (...args: unknown[]) => mockLoggerWarn(...args),
    info: vi.fn(),
  },
}));

import { syncMonth, syncMonthWithMeta, peekMonthCache, __setMonthDeltaSyncEnabledForTests } from '../../lib/firestore/monthlySync';
import {
  getMonth,
  setMonth,
  SCHEMA_VERSION,
  __setMonthCacheBackendForTests,
  type MonthCacheBackend,
} from '../../lib/monthCache';

const COL = 'activityPlans';
const ORG = 'org-1';
const YM = '2026-06';
const FIVE_MIN = 5 * 60 * 1000;

// monthCache 는 실제 모듈 + 인메모리 백엔드 주입 (jsdom 에 IndexedDB 불필요)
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

// 테스트용 스키마 — catch 폴백이 없어 safeParse 실패 경로를 검증할 수 있다
const TestSchema = z.object({
  id: z.string(),
  date: z.string(),
  name: z.string(),
});
type TestDoc = z.infer<typeof TestSchema>;

const fromDoc = (id: string, data: Record<string, unknown>): TestDoc => ({
  id,
  date: typeof data.date === 'string' ? data.date : '',
  name: typeof data.name === 'string' ? data.name : '',
});

/** 서버 스냅샷 문서 — updatedAt 은 Zod 변환 전의 raw Timestamp 형태(toMillis) */
function serverDoc(id: string, date: string, updatedAtMs: number, name = `name-${id}`) {
  return { id, data: () => ({ date, name, updatedAt: { toMillis: () => updatedAtMs } }) };
}

function cachedDoc(id: string, date: string, name = `name-${id}`): TestDoc {
  return { id, date, name };
}

function isDeltaQuery(q: FakeQuery): boolean {
  return q.args.some((a) => !!a && typeof a === 'object' && (a as FakeWhere).field === 'updatedAt');
}

function isFullQuery(q: FakeQuery): boolean {
  return q.args.some((a) => !!a && typeof a === 'object' && (a as { type?: string }).type === 'orderBy');
}

/** 델타/풀 쿼리에 각각 다른 결과를 돌려주는 getDocs 구현 */
function stubGetDocs({ delta, full }: { delta?: ReturnType<typeof serverDoc>[]; full?: ReturnType<typeof serverDoc>[] }) {
  mockGetDocs.mockImplementation(async (q: FakeQuery) => {
    if (isDeltaQuery(q)) return { docs: delta ?? [] };
    if (isFullQuery(q)) return { docs: full ?? [] };
    throw new Error('알 수 없는 쿼리 형태');
  });
}

function stubServerCount(count: number) {
  mockGetCountFromServer.mockResolvedValue({ data: () => ({ count }) });
}

function deltaCalls(): FakeQuery[] {
  return mockGetDocs.mock.calls.map((c) => c[0] as FakeQuery).filter(isDeltaQuery);
}

function fullCalls(): FakeQuery[] {
  return mockGetDocs.mock.calls.map((c) => c[0] as FakeQuery).filter(isFullQuery);
}

async function seedCache(docs: TestDoc[], overrides: { watermark?: number; lastFullSyncAt?: number; schemaVersion?: number } = {}) {
  await setMonth(COL, ORG, YM, {
    docs,
    watermark: overrides.watermark ?? 1_000_000,
    lastFullSyncAt: overrides.lastFullSyncAt ?? Date.now(),
    schemaVersion: overrides.schemaVersion ?? SCHEMA_VERSION,
  });
}

function runSync() {
  return syncMonth<TestDoc>({ col: COL, orgId: ORG, yearMonth: YM, schema: TestSchema, fromDoc });
}

let backend: ReturnType<typeof createMemoryBackend>;

beforeEach(() => {
  vi.clearAllMocks();
  backend = createMemoryBackend();
  __setMonthCacheBackendForTests(backend);
  __setMonthDeltaSyncEnabledForTests(true);
});

afterEach(() => {
  __setMonthCacheBackendForTests(null);
  __setMonthDeltaSyncEnabledForTests(true);
});

describe('syncMonth', () => {
  describe('첫 진입 (캐시 없음)', () => {
    it('전체 페치 1회로 가져와 서버 워터마크와 함께 캐시한다', async () => {
      stubGetDocs({ full: [serverDoc('p1', '2026-06-01', 5000), serverDoc('p2', '2026-06-02', 7000)] });

      const result = await runSync();

      expect(result.map((d) => d.id)).toEqual(['p1', 'p2']);
      expect(fullCalls()).toHaveLength(1);
      expect(deltaCalls()).toHaveLength(0);
      expect(mockGetCountFromServer).not.toHaveBeenCalled();

      const entry = await getMonth(COL, ORG, YM);
      expect(entry?.docs).toHaveLength(2);
      // 워터마크 = 서버 updatedAt 최댓값 (클라이언트 시계 아님)
      expect(entry?.watermark).toBe(7000);
    });
  });

  describe('재진입 (델타 동기화)', () => {
    it('변경 없으면 델타+개수 대조만으로 캐시를 그대로 돌려준다', async () => {
      await seedCache([cachedDoc('p1', '2026-06-01'), cachedDoc('p2', '2026-06-02')]);
      stubGetDocs({ delta: [] });
      stubServerCount(2);

      const result = await runSync();

      expect(result.map((d) => d.id)).toEqual(['p1', 'p2']);
      expect(deltaCalls()).toHaveLength(1);
      expect(fullCalls()).toHaveLength(0);
      expect(mockGetCountFromServer).toHaveBeenCalledTimes(1);
    });

    it('델타 머지는 id 기준 멱등이다 — 같은 문서가 거듭 와도 중복되지 않는다', async () => {
      await seedCache([cachedDoc('p1', '2026-06-01'), cachedDoc('p2', '2026-06-02')], { watermark: 1_000_000 });
      // 캐시에 이미 있는 p1 의 수정본이 델타로 두 번 도착
      stubGetDocs({ delta: [serverDoc('p1', '2026-06-01', 1_500_000, '수정1'), serverDoc('p1', '2026-06-01', 1_600_000, '수정2')] });
      stubServerCount(2);

      const first = await runSync();
      expect(first).toHaveLength(2);
      expect(first.find((d) => d.id === 'p1')?.name).toBe('수정2');

      // 같은 델타가 또 와도(5분 중첩 재수신) 결과는 동일
      const second = await runSync();
      expect(second).toEqual(first);
    });

    it('워터마크는 본 서버 updatedAt 의 최댓값으로 전진하고, 다음 델타 쿼리는 (워터마크-5분)부터 읽는다', async () => {
      await seedCache([cachedDoc('p1', '2026-06-01')], { watermark: 1_000_000 });
      stubGetDocs({ delta: [serverDoc('p2', '2026-06-02', 9_000_000), serverDoc('p3', '2026-06-03', 8_000_000)] });
      stubServerCount(3);

      // 1차: 델타 쿼리 하한 = 기존 워터마크 - 5분
      await runSync();
      const firstDelta = deltaCalls()[0];
      const firstBound = firstDelta.args.find((a): a is FakeWhere => !!a && typeof a === 'object' && (a as FakeWhere).field === 'updatedAt');
      expect((firstBound?.value as { ms: number }).ms).toBe(1_000_000 - FIVE_MIN);

      // 워터마크가 최댓값(9_000_000)으로 전진했는지 확인
      expect((await getMonth(COL, ORG, YM))?.watermark).toBe(9_000_000);

      // 2차: 새 하한 = 새 워터마크 - 5분
      stubServerCount(3);
      await runSync();
      const secondDelta = deltaCalls()[1];
      const secondBound = secondDelta.args.find((a): a is FakeWhere => !!a && typeof a === 'object' && (a as FakeWhere).field === 'updatedAt');
      expect((secondBound?.value as { ms: number }).ms).toBe(9_000_000 - FIVE_MIN);
    });

    it('반환 순서는 기존 쿼리와 동일하게 date(동률 시 id) 오름차순이다', async () => {
      await seedCache([cachedDoc('p9', '2026-06-20'), cachedDoc('p5', '2026-06-03')]);
      stubGetDocs({ delta: [serverDoc('p1', '2026-06-03', 2_000_000)] });
      stubServerCount(3);

      const result = await runSync();

      expect(result.map((d) => d.id)).toEqual(['p1', 'p5', 'p9']);
    });
  });

  describe('삭제 감지 (개수 대조)', () => {
    it('서버 개수와 머지 결과가 어긋나면(유령 문서) 전체 재페치로 교체한다', async () => {
      await seedCache([cachedDoc('p1', '2026-06-01'), cachedDoc('p2', '2026-06-02')]);
      stubGetDocs({
        delta: [],
        full: [serverDoc('p2', '2026-06-02', 3_000_000)], // p1 은 다른 기기에서 삭제됨
      });
      stubServerCount(1);

      const result = await runSync();

      expect(result.map((d) => d.id)).toEqual(['p2']);
      expect(deltaCalls()).toHaveLength(1);
      expect(fullCalls()).toHaveLength(1);
      // 캐시 블롭도 통째로 교체된다
      expect((await getMonth(COL, ORG, YM))?.docs).toHaveLength(1);
    });
  });

  describe('7일 재대조', () => {
    it('lastFullSyncAt 이 7일보다 오래되면 델타 없이 무조건 전체 재페치한다', async () => {
      await seedCache([cachedDoc('p1', '2026-06-01')], { lastFullSyncAt: Date.now() - 8 * 24 * 60 * 60 * 1000 });
      stubGetDocs({ full: [serverDoc('p1', '2026-06-01', 4_000_000)] });

      await runSync();

      expect(deltaCalls()).toHaveLength(0);
      expect(fullCalls()).toHaveLength(1);
      // lastFullSyncAt 이 갱신된다
      const entry = await getMonth(COL, ORG, YM);
      expect(Date.now() - (entry?.lastFullSyncAt ?? 0)).toBeLessThan(60_000);
    });
  });

  describe('킬 스위치', () => {
    it('비활성화 시 캐시를 읽지도 쓰지도 않고 전체 페치만 한다', async () => {
      __setMonthDeltaSyncEnabledForTests(false);
      await seedCache([cachedDoc('stale', '2026-06-01')]);
      stubGetDocs({ full: [serverDoc('p1', '2026-06-01', 5_000_000)] });

      const result = await runSync();

      expect(result.map((d) => d.id)).toEqual(['p1']);
      expect(deltaCalls()).toHaveLength(0);
      expect(fullCalls()).toHaveLength(1);
      // 캐시는 그대로 (덮어쓰지 않음)
      expect((await getMonth(COL, ORG, YM))?.docs).toEqual([cachedDoc('stale', '2026-06-01')]);
    });
  });

  describe('폴백 경로', () => {
    it('델타 쿼리가 failed-precondition(인덱스 누락)이면 로깅 후 전체 페치로 폴백한다', async () => {
      await seedCache([cachedDoc('p1', '2026-06-01')]);
      mockGetDocs.mockImplementation(async (q: FakeQuery) => {
        if (isDeltaQuery(q)) return Promise.reject(Object.assign(new Error('The query requires an index.'), { code: 'failed-precondition' }));
        return { docs: [serverDoc('p1', '2026-06-01', 5_000_000)] };
      });

      const result = await runSync();

      expect(result.map((d) => d.id)).toEqual(['p1']);
      expect(fullCalls()).toHaveLength(1);
      expect(mockLoggerError).toHaveBeenCalledTimes(1);
    });

    it('getCountFromServer 실패 등 일반 에러도 전체 페치로 폴백한다', async () => {
      await seedCache([cachedDoc('p1', '2026-06-01')]);
      stubGetDocs({ delta: [], full: [serverDoc('p1', '2026-06-01', 5_000_000)] });
      mockGetCountFromServer.mockRejectedValue(new Error('unavailable'));

      const result = await runSync();

      expect(result.map((d) => d.id)).toEqual(['p1']);
      expect(fullCalls()).toHaveLength(1);
      expect(mockLoggerWarn).toHaveBeenCalledTimes(1);
    });

    it('캐시 문서가 Zod 검증에 실패하면 캐시 미스로 보고 전체 페치한다', async () => {
      // date 가 숫자 → TestSchema safeParse 실패
      await seedCache([{ id: 'p1', date: 123, name: 'x' } as unknown as TestDoc]);
      stubGetDocs({ full: [serverDoc('p1', '2026-06-01', 5_000_000)] });

      const result = await runSync();

      expect(result.map((d) => d.id)).toEqual(['p1']);
      expect(deltaCalls()).toHaveLength(0);
      expect(fullCalls()).toHaveLength(1);
    });

    it('IndexedDB 사용 불가(백엔드 null)면 매번 전체 페치한다 (기존 동작 유지)', async () => {
      __setMonthCacheBackendForTests(null);
      stubGetDocs({ full: [serverDoc('p1', '2026-06-01', 5_000_000)] });

      const result = await runSync();

      expect(result.map((d) => d.id)).toEqual(['p1']);
      expect(deltaCalls()).toHaveLength(0);
      expect(fullCalls()).toHaveLength(1);
    });
  });

  describe('오프라인', () => {
    it('캐시가 있으면 네트워크 없이 캐시를 돌려준다', async () => {
      await seedCache([cachedDoc('p2', '2026-06-02'), cachedDoc('p1', '2026-06-01')]);
      // navigator.onLine 은 프로토타입 속성이므로 own 속성으로 덮었다가 finally 에서 삭제해 복원
      Object.defineProperty(navigator, 'onLine', { value: false, configurable: true });
      try {
        const result = await runSync();
        expect(result.map((d) => d.id)).toEqual(['p1', 'p2']);
        expect(mockGetDocs).not.toHaveBeenCalled();
        expect(mockGetCountFromServer).not.toHaveBeenCalled();
      } finally {
        delete (navigator as { onLine?: boolean }).onLine;
      }
    });

    it('캐시가 없으면 전체 페치를 시도한다 (SDK 캐시/실패는 기존 동작 그대로)', async () => {
      Object.defineProperty(navigator, 'onLine', { value: false, configurable: true });
      try {
        stubGetDocs({ full: [serverDoc('p1', '2026-06-01', 5_000_000)] });
        const result = await runSync();
        expect(result.map((d) => d.id)).toEqual(['p1']);
        expect(fullCalls()).toHaveLength(1);
      } finally {
        delete (navigator as { onLine?: boolean }).onLine;
      }
    });
  });
});

describe('syncMonthWithMeta', () => {
  it('문서와 함께 워터마크(서버 updatedAt 최댓값)를 반환한다', async () => {
    await seedCache([cachedDoc('p1', '2026-06-01')], { watermark: 1_000_000 });
    stubGetDocs({ delta: [serverDoc('p2', '2026-06-02', 9_000_000)] });
    stubServerCount(2);

    const { docs, watermark } = await syncMonthWithMeta<TestDoc>({ col: COL, orgId: ORG, yearMonth: YM, schema: TestSchema, fromDoc });

    expect(docs.map((d) => d.id)).toEqual(['p1', 'p2']);
    expect(watermark).toBe(9_000_000);
  });
});

describe('peekMonthCache (첫페인트 전용 캐시 훔쳐보기)', () => {
  function runPeek() {
    return peekMonthCache<TestDoc>({ col: COL, orgId: ORG, yearMonth: YM, schema: TestSchema });
  }

  it('캐시 히트 시 서버 조회 없이 (date, id) 정렬된 문서를 돌려준다', async () => {
    await seedCache([cachedDoc('p2', '2026-06-05'), cachedDoc('p1', '2026-06-01')]);

    const result = await runPeek();

    expect(result?.map((d) => d.id)).toEqual(['p1', 'p2']);
    expect(mockGetDocs).not.toHaveBeenCalled();
    expect(mockGetCountFromServer).not.toHaveBeenCalled();
  });

  it('캐시 미스면 null (호출 측이 getDocsFromCache 폴백을 탄다)', async () => {
    expect(await runPeek()).toBeNull();
  });

  it('캐시 문서가 Zod 재검증에 실패하면 null', async () => {
    await seedCache([{ id: 'p1', date: 123, name: 'x' } as unknown as TestDoc]);
    expect(await runPeek()).toBeNull();
  });

  it('킬 스위치가 꺼져 있으면 캐시가 있어도 null', async () => {
    __setMonthDeltaSyncEnabledForTests(false);
    await seedCache([cachedDoc('p1', '2026-06-01')]);
    expect(await runPeek()).toBeNull();
  });
});
