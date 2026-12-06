import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// === firebase/firestore Mock (저장소 컨벤션: 최상단 vi.fn + 팩토리 위임) ===
const mockGetDocs = vi.fn();
const mockGetCountFromServer = vi.fn();
const mockOnSnapshot = vi.fn();

interface FakeQuery { type: 'query'; args: unknown[] }
interface FakeWhere { type: 'where'; field: string; op: string; value: unknown }

vi.mock('firebase/firestore', () => ({
  collection: (_db: unknown, col: string) => ({ type: 'collection', col }),
  doc: vi.fn(),
  getDoc: vi.fn(),
  getDocs: (...args: unknown[]) => mockGetDocs(...args),
  getDocsFromCache: vi.fn(),
  addDoc: vi.fn(),
  updateDoc: vi.fn(),
  deleteDoc: vi.fn(),
  query: (...args: unknown[]): FakeQuery => ({ type: 'query', args }),
  where: (field: string, op: string, value: unknown): FakeWhere => ({ type: 'where', field, op, value }),
  orderBy: (field: string) => ({ type: 'orderBy', field }),
  limit: vi.fn(),
  startAfter: vi.fn(),
  writeBatch: vi.fn(),
  runTransaction: vi.fn(),
  serverTimestamp: () => 'mocked-server-timestamp',
  getCountFromServer: (...args: unknown[]) => mockGetCountFromServer(...args),
  onSnapshot: (...args: unknown[]) => mockOnSnapshot(...args),
  Timestamp: {
    fromMillis: (ms: number) => ({ type: 'timestamp', ms, toMillis: () => ms }),
  },
}));

vi.mock('../../lib/firebase', () => ({ db: {} }));
vi.mock('../../lib/logger', () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
}));

import { subscribeActivityRecordsByMonth } from '../../lib/firestore/activityRecords';
import { localCache } from '../../lib/localCache';
import {
  setMonth,
  SCHEMA_VERSION,
  __setMonthCacheBackendForTests,
  type MonthCacheBackend,
} from '../../lib/monthCache';
import type { ActivityRecord } from '../../types/activityRecord';

const COL = 'activityRecords';
const ORG = 'org-1';
const YM = '2026-06';
const FIVE_MIN = 5 * 60 * 1000;
// 프로덕션 불변식: 워터마크 = 그 월에서 본 서버 updatedAt 의 최댓값.
// 캐시 문서들의 updatedAt(기본 2026-06-01T00:00:00Z)보다 작지 않아야 한다.
const WATERMARK = Date.parse('2026-06-01T00:00:00.000Z');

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

/** 캐시(IndexedDB)에 들어있는 형태 — ActivityRecordSchema 는 전 필드 catch 폴백이라 최소 필드로 충분 */
function cachedDoc(id: string, date: string, name: string, updatedAtIso = '2026-06-01T00:00:00.000Z') {
  return { id, date, beneficiaryName: name, updatedAt: updatedAtIso };
}

/** 좁은 리스너의 docChanges 로 도착하는 서버 문서 (raw Timestamp 형태) */
function serverChangeDoc(id: string, date: string, name: string, updatedAtMs: number) {
  return {
    id,
    data: () => ({
      date,
      beneficiaryName: name,
      updatedAt: { toMillis: () => updatedAtMs, toDate: () => new Date(updatedAtMs) },
    }),
  };
}

function isDeltaQuery(q: FakeQuery): boolean {
  return q.args.some((a) => !!a && typeof a === 'object' && (a as FakeWhere).field === 'updatedAt');
}

function isFullQuery(q: FakeQuery): boolean {
  return q.args.some((a) => !!a && typeof a === 'object' && (a as { type?: string }).type === 'orderBy');
}

/** 초기 동기화가 「캐시 히트 + 빈 델타 + 개수 일치」로 끝나도록 스텁 */
function stubCheapSync(serverCount: number) {
  mockGetDocs.mockImplementation(async (q: FakeQuery) => {
    if (isDeltaQuery(q)) return { docs: [] };
    throw new Error('풀 페치가 호출되면 안 되는 시나리오');
  });
  mockGetCountFromServer.mockResolvedValue({ data: () => ({ count: serverCount }) });
}

async function seedCache(docs: unknown[]) {
  await setMonth(COL, ORG, YM, {
    docs,
    watermark: WATERMARK,
    lastFullSyncAt: Date.now(),
    schemaVersion: SCHEMA_VERSION,
  });
}

type SnapshotCb = (snap: { docChanges: () => unknown[] }) => void;

/** onSnapshot 캡처 — 좁은 리스너/레거시 리스너의 (query, cb, errCb, unsub) */
function captureSnapshots() {
  const captured: { query: FakeQuery; cb: SnapshotCb; errCb: (e: unknown) => void; unsub: ReturnType<typeof vi.fn> }[] = [];
  mockOnSnapshot.mockImplementation((q: FakeQuery, cb: SnapshotCb, errCb: (e: unknown) => void) => {
    const unsub = vi.fn();
    captured.push({ query: q, cb, errCb, unsub });
    return unsub;
  });
  return captured;
}

/** 마이크로태스크 큐 비우기 (초기 IIFE 의 await 체인 소진용) */
async function flushMicrotasks(times = 10) {
  for (let i = 0; i < times; i++) await Promise.resolve();
}

let backend: ReturnType<typeof createMemoryBackend>;
let unsubscribers: (() => void)[];

beforeEach(() => {
  vi.clearAllMocks();
  localCache.clear();
  backend = createMemoryBackend();
  __setMonthCacheBackendForTests(backend);
  unsubscribers = [];
});

afterEach(() => {
  unsubscribers.forEach((u) => u());
  __setMonthCacheBackendForTests(null);
  vi.useRealTimers();
});

function subscribe(onUpdate: (records: ActivityRecord[]) => void) {
  const unsub = subscribeActivityRecordsByMonth(ORG, YM, onUpdate);
  unsubscribers.push(unsub);
  return unsub;
}

describe('subscribeActivityRecordsByMonth (하이브리드 델타 구독)', () => {
  it('초기: 델타 동기화 결과를 (date, beneficiaryName) 순으로 1회 통지하고, 워터마크-중첩 좁은 리스너를 붙인다', async () => {
    await seedCache([cachedDoc('a', '2026-06-02', '홍길동'), cachedDoc('b', '2026-06-01', '김철수')]);
    stubCheapSync(2);
    const snapshots = captureSnapshots();

    const onUpdate = vi.fn();
    subscribe(onUpdate);
    await flushMicrotasks();

    expect(onUpdate).toHaveBeenCalledTimes(1);
    const first = onUpdate.mock.calls[0][0] as ActivityRecord[];
    expect(first.map((r) => r.id)).toEqual(['b', 'a']); // date 오름차순

    // 좁은 리스너: updatedAt > (워터마크 - 5분 중첩), orderBy 없음
    expect(snapshots).toHaveLength(1);
    const updatedAtWhere = snapshots[0].query.args.find(
      (a) => !!a && typeof a === 'object' && (a as FakeWhere).field === 'updatedAt',
    ) as FakeWhere;
    expect(updatedAtWhere.op).toBe('>');
    expect((updatedAtWhere.value as { ms: number }).ms).toBe(WATERMARK - FIVE_MIN);
    expect(isFullQuery(snapshots[0].query)).toBe(false);
  });

  it('좁은 리스너의 added/modified/removed 이벤트가 통지 배열에 병합·반영된다', async () => {
    await seedCache([cachedDoc('a', '2026-06-02', '홍길동')]);
    stubCheapSync(1);
    const snapshots = captureSnapshots();

    const onUpdate = vi.fn();
    subscribe(onUpdate);
    await flushMicrotasks();
    expect(snapshots).toHaveLength(1);

    // 직원이 새 기록 제출 → added 즉시 반영
    snapshots[0].cb({
      docChanges: () => [{ type: 'added', doc: serverChangeDoc('c', '2026-06-03', '신규', WATERMARK + 60_000) }],
    });
    let latest = onUpdate.mock.calls.at(-1)![0] as ActivityRecord[];
    expect(latest.map((r) => r.id)).toEqual(['a', 'c']);

    // 좁은 집합 안 문서 삭제 → removed 반영
    snapshots[0].cb({
      docChanges: () => [{ type: 'removed', doc: serverChangeDoc('c', '2026-06-03', '신규', WATERMARK + 60_000) }],
    });
    latest = onUpdate.mock.calls.at(-1)![0] as ActivityRecord[];
    expect(latest.map((r) => r.id)).toEqual(['a']);
  });

  it('같은 기기 mutation(localCache 무효화) 시 디바운스 후 재동기화해 「옛 문서 삭제」를 반영한다', async () => {
    vi.useFakeTimers();
    await seedCache([cachedDoc('a', '2026-06-02', '홍길동'), cachedDoc('b', '2026-06-01', '김철수')]);
    stubCheapSync(2);
    captureSnapshots();

    const onUpdate = vi.fn();
    subscribe(onUpdate);
    await flushMicrotasks(); // 초기 IIFE 는 타이머와 무관한 await 체인
    expect(onUpdate).toHaveBeenCalledTimes(1);

    // deleteActivityRecord 를 흉내: removeIdEverywhere(캐시에서 a 제거) 후 localCache 무효화
    await seedCache([cachedDoc('b', '2026-06-01', '김철수')]);
    stubCheapSync(1);
    localCache.invalidatePrefix('activityRecords_');

    await vi.advanceTimersByTimeAsync(500); // 디바운스(400ms) 통과
    const latest = onUpdate.mock.calls.at(-1)![0] as ActivityRecord[];
    expect(latest.map((r) => r.id)).toEqual(['b']);
  });

  it('초기 동기화 실패 시 레거시 풀 리스너(orderBy 쿼리)로 폴백한다', async () => {
    // 캐시 미스 + 풀 페치 실패 → 하이브리드 초기화 실패 경로
    mockGetDocs.mockRejectedValue(new Error('network down'));
    const snapshots = captureSnapshots();

    const onUpdate = vi.fn();
    subscribe(onUpdate);
    await flushMicrotasks();

    expect(snapshots).toHaveLength(1);
    expect(isFullQuery(snapshots[0].query)).toBe(true); // 레거시 = orderBy 포함 풀 쿼리

    // 레거시 리스너 통지 형태(snap.docs)로 동작 확인
    (snapshots[0].cb as unknown as (snap: { docs: unknown[] }) => void)({
      docs: [{ id: 'x', data: () => ({ date: '2026-06-05', beneficiaryName: '폴백' }) }],
    });
    const latest = onUpdate.mock.calls.at(-1)![0] as ActivityRecord[];
    expect(latest.map((r) => r.id)).toEqual(['x']);
  });

  it('구독 해제 후에는 리스너가 해제되고 늦은 이벤트·재동기화가 무시된다', async () => {
    vi.useFakeTimers();
    await seedCache([cachedDoc('a', '2026-06-02', '홍길동')]);
    stubCheapSync(1);
    const snapshots = captureSnapshots();

    const onUpdate = vi.fn();
    const unsub = subscribe(onUpdate);
    await flushMicrotasks(); // 초기 IIFE 는 타이머와 무관한 await 체인
    expect(onUpdate).toHaveBeenCalledTimes(1);

    unsub();
    expect(snapshots[0].unsub).toHaveBeenCalledTimes(1);

    // 늦게 도착한 스냅샷 이벤트는 무시
    snapshots[0].cb({
      docChanges: () => [{ type: 'added', doc: serverChangeDoc('z', '2026-06-09', '늦음', WATERMARK + 60_000) }],
    });
    expect(onUpdate).toHaveBeenCalledTimes(1);

    // 해제 후 mutation 무효화도 재동기화를 일으키지 않는다
    const getDocsCallsBefore = mockGetDocs.mock.calls.length;
    localCache.invalidatePrefix('activityRecords_');
    await vi.advanceTimersByTimeAsync(1000);
    expect(mockGetDocs.mock.calls.length).toBe(getDocsCallsBefore);
  });
});
