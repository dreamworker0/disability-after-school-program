/**
 * 월 단위 델타 동기화 전용 커스텀 IndexedDB 캐시.
 *
 * Firestore SDK의 persistentLocalCache를 쓰지 않는 이유:
 * 일회성 getDocs는 서버에서 삭제된 문서를 SDK 캐시에서 절대 퇴거시키지 않아
 * "유령 문서"가 영원히 남고, 델타 동기화의 개수 대조(3단계)가 영원히 어긋난다.
 * 그래서 우리가 직접 소유·교체할 수 있는 별도 IndexedDB 스토어를 둔다.
 *
 * - 키: `${col}|${orgId}|${yearMonth}`
 * - 값: { docs, watermark(epoch ms), lastFullSyncAt(epoch ms), schemaVersion }
 * - IndexedDB를 쓸 수 없는 환경(프라이빗 모드 등)에서는 모든 연산이 조용히
 *   no-op이 된다 (getMonth → null). src/lib/firebase.ts의 가용성 검사 패턴 참고.
 * - 문서별 Zod 검증은 스키마를 소유한 monthlySync 쪽 책임이다. 여기서는
 *   엔트리 골격(타입)만 구조적으로 검사한다.
 */

export const SCHEMA_VERSION = 1;

const DB_NAME = 'month-delta-cache';
const DB_VERSION = 1;
const STORE = 'months';

export interface MonthCacheEntry {
  /** 캐시된 월 문서들 (Zod 파싱을 통과한 평면 객체 — monthlySync가 재검증) */
  docs: unknown[];
  /** 지금까지 본 서버 updatedAt의 최댓값 (epoch ms) — 절대 클라이언트 시계가 아님 */
  watermark: number;
  /** 마지막 전체(full) 페치 시각 (epoch ms) — 7일 주기 재대조 판단용 */
  lastFullSyncAt: number;
  /** SCHEMA_VERSION 불일치 시 캐시 미스로 취급 */
  schemaVersion: number;
}

/** 저장 백엔드 인터페이스 — 테스트에서 인메모리 구현으로 교체 가능 */
export interface MonthCacheBackend {
  get(key: string): Promise<unknown>;
  set(key: string, value: MonthCacheEntry): Promise<void>;
  delete(key: string): Promise<void>;
  keys(): Promise<string[]>;
}

function makeKey(col: string, orgId: string, yearMonth: string): string {
  return `${col}|${orgId}|${yearMonth}`;
}

function isMonthCacheEntry(value: unknown): value is MonthCacheEntry {
  if (!value || typeof value !== 'object') return false;
  const e = value as Record<string, unknown>;
  return (
    Array.isArray(e.docs) &&
    typeof e.watermark === 'number' &&
    typeof e.lastFullSyncAt === 'number' &&
    typeof e.schemaVersion === 'number'
  );
}

function docHasId(doc: unknown, ids: ReadonlySet<string>): boolean {
  if (!doc || typeof doc !== 'object') return false;
  const id = (doc as Record<string, unknown>).id;
  return typeof id === 'string' && ids.has(id);
}

// === IndexedDB 백엔드 (raw API를 Promise로 감쌈 — 외부 의존성 없음) ===

function createIndexedDbBackend(): MonthCacheBackend | null {
  if (typeof indexedDB === 'undefined') return null;

  let dbPromise: Promise<IDBDatabase> | null = null;

  function openDb(): Promise<IDBDatabase> {
    if (!dbPromise) {
      dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
        try {
          const req = indexedDB.open(DB_NAME, DB_VERSION);
          req.onupgradeneeded = () => {
            if (!req.result.objectStoreNames.contains(STORE)) {
              req.result.createObjectStore(STORE);
            }
          };
          req.onsuccess = () => resolve(req.result);
          req.onerror = () => reject(req.error ?? new Error('monthCache: indexedDB open 실패'));
          req.onblocked = () => reject(new Error('monthCache: indexedDB open blocked'));
        } catch (err) {
          reject(err);
        }
      });
    }
    return dbPromise;
  }

  async function withStore<R>(
    mode: IDBTransactionMode,
    run: (store: IDBObjectStore) => IDBRequest<R>,
  ): Promise<R> {
    const db = await openDb();
    return new Promise<R>((resolve, reject) => {
      try {
        const tx = db.transaction(STORE, mode);
        const req = run(tx.objectStore(STORE));
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error ?? new Error('monthCache: indexedDB 요청 실패'));
      } catch (err) {
        reject(err);
      }
    });
  }

  return {
    get: (key) => withStore('readonly', (s) => s.get(key)),
    set: async (key, value) => {
      await withStore('readwrite', (s) => s.put(value, key));
    },
    delete: async (key) => {
      await withStore('readwrite', (s) => s.delete(key));
    },
    keys: async () => {
      const keys = await withStore('readonly', (s) => s.getAllKeys());
      return keys.map((k) => String(k));
    },
  };
}

// === 백엔드 상태 (지연 초기화 + 테스트 주입 지점) ===

let backend: MonthCacheBackend | null | undefined;

function getBackend(): MonthCacheBackend | null {
  if (backend === undefined) {
    try {
      backend = createIndexedDbBackend();
    } catch {
      backend = null;
    }
  }
  return backend;
}

/** 테스트 전용: 저장 백엔드 교체 (jsdom에는 IndexedDB가 없을 수 있음) */
export function __setMonthCacheBackendForTests(b: MonthCacheBackend | null | undefined): void {
  backend = b;
}

// === 공개 API — 모든 연산은 실패 시 조용히 no-op (캐시는 항상 선택적 최적화) ===

/** 캐시된 월 엔트리 조회. 미존재·골격 불일치·schemaVersion 불일치·IndexedDB 불가 → null */
export async function getMonth(col: string, orgId: string, yearMonth: string): Promise<MonthCacheEntry | null> {
  const b = getBackend();
  if (!b) return null;
  try {
    const raw = await b.get(makeKey(col, orgId, yearMonth));
    if (!isMonthCacheEntry(raw)) return null;
    if (raw.schemaVersion !== SCHEMA_VERSION) return null;
    return raw;
  } catch {
    return null;
  }
}

/** 월 엔트리 전체 저장(교체) */
export async function setMonth(col: string, orgId: string, yearMonth: string, entry: MonthCacheEntry): Promise<void> {
  const b = getBackend();
  if (!b) return;
  try {
    await b.set(makeKey(col, orgId, yearMonth), entry);
  } catch {
    // no-op: 캐시 저장 실패는 동작에 영향 없음 (다음 진입 시 full fetch)
  }
}

/** 특정 월 엔트리에서 문서 id들을 제거 (삭제 뮤테이션 직후 비용 절감용 훅) */
export async function removeIds(col: string, orgId: string, yearMonth: string, ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  const b = getBackend();
  if (!b) return;
  try {
    const key = makeKey(col, orgId, yearMonth);
    const raw = await b.get(key);
    if (!isMonthCacheEntry(raw)) return;
    const idSet = new Set(ids);
    const next = raw.docs.filter((d) => !docHasId(d, idSet));
    if (next.length === raw.docs.length) return;
    await b.set(key, { ...raw, docs: next });
  } catch {
    // no-op
  }
}

/** 해당 컬렉션의 모든 캐시 월에서 문서 id 제거 — orgId/날짜를 모르는 id 단독 삭제용 */
export async function removeIdEverywhere(col: string, id: string): Promise<void> {
  const b = getBackend();
  if (!b) return;
  try {
    const prefix = `${col}|`;
    const keys = (await b.keys()).filter((k) => k.startsWith(prefix));
    const idSet = new Set([id]);
    for (const key of keys) {
      const raw = await b.get(key);
      if (!isMonthCacheEntry(raw)) continue;
      const next = raw.docs.filter((d) => !docHasId(d, idSet));
      if (next.length === raw.docs.length) continue;
      await b.set(key, { ...raw, docs: next });
    }
  } catch {
    // no-op
  }
}

/** 여러 월 엔트리 통째로 폐기 (대량 업로드 등 광범위 변경 후) */
export async function dropMonths(col: string, orgId: string, yearMonths: string[]): Promise<void> {
  const b = getBackend();
  if (!b) return;
  try {
    for (const ym of yearMonths) {
      await b.delete(makeKey(col, orgId, ym));
    }
  } catch {
    // no-op
  }
}

/**
 * 저장된 월 엔트리를 모두 지운다 — 로그아웃 때 호출(lib/auth.ts logout).
 * 이 저장소에는 기관의 활동 기록·계획(이용자 이름 포함)이 들어 있어, 공용 PC 에서 로그아웃 뒤에도
 * 다음 사람이 개발자 도구로 읽을 수 있었다(2026-12 보안 점검). 연결을 닫지 않고 키를 지우는 방식이라
 * 열린 연결 때문에 deleteDatabase 가 막히는 일이 없다.
 */
export async function clearAllMonths(): Promise<void> {
  const b = getBackend();
  if (!b) return;
  try {
    const keys = await b.keys();
    for (const key of keys) {
      await b.delete(key);
    }
  } catch {
    // no-op
  }
}
