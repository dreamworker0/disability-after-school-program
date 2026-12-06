import {
  collection, query, where, orderBy, getDocs, getCountFromServer, Timestamp,
} from 'firebase/firestore';
import { db } from '../firebase';
import { logger } from '../logger';
import * as monthCache from '../monthCache';
import { SCHEMA_VERSION } from '../monthCache';

/**
 * 월 단위 델타 동기화 (read 비용 절감의 핵심).
 *
 * 기존: 화면 진입마다 해당 조직-월 전체 풀스캔 (5,000+ 과금 read).
 * 변경: 진입마다 「변경된 문서 수 + 집계 쿼리 약간」만 읽는다.
 *
 * 진입당 절차:
 *  1. 커스텀 IndexedDB(monthCache)에서 캐시된 월 로드.
 *  2. 델타 쿼리: orgId == X, date 월 범위, updatedAt > (워터마크 - 5분 중첩).
 *     문서 id 기준 머지(멱등). 워터마크는 서버 updatedAt의 최댓값만 사용 —
 *     절대 클라이언트 시계 금지. Zod 파싱이 Timestamp를 ISO 문자열로 바꾸기
 *     전에 raw doc.data()에서 읽는다.
 *  3. 삭제 감지: updatedAt 조건만 뺀 동일 쿼리의 getCountFromServer 와 머지 후
 *     로컬 개수 대조. 추가는 항상 델타가 잡으므로, 불일치 == 유령 문서(삭제
 *     또는 월 밖으로 날짜 이동) → 월 전체 재페치로 블롭 교체. (5천 건 기준 ~5-6 read)
 *  4. lastFullSyncAt 이 7일보다 오래됐으면 무조건 전체 재페치(재대조).
 *  5. 모든 실패 경로는 전체 페치(= 기존 동작)로 수렴: IndexedDB 불가(프라이빗
 *     모드), 캐시 문서 Zod safeParse 실패(AI_RULES: as 캐스팅·bare parse 금지),
 *     failed-precondition(복합 인덱스 미생성), 오프라인(캐시 있으면 동기화 없이
 *     캐시 반환, 없으면 전체 페치 시도).
 *
 * 인덱스 주의: 델타 쿼리는 firestore.indexes.json 의
 * `orgId ASC, date ASC, updatedAt ASC` 복합 인덱스(activityPlans/activityRecords)가
 * 필요하다. 인덱스가 없으면 Firestore가 failed-precondition을 던지는데, 이때
 * 콘솔 에러 메시지에 정확한 인덱스 생성 링크가 포함되며, 이 코드는 이미 전체
 * 페치로 폴백하므로 기능은 깨지지 않는다 (비용만 기존 수준으로 회귀).
 */

/** 킬 스위치 — false 면 syncMonth 는 캐시를 건드리지 않고 항상 전체 페치만 한다 */
export const MONTH_DELTA_SYNC_ENABLED = true;

let deltaSyncEnabled = MONTH_DELTA_SYNC_ENABLED;

/** 테스트 전용: 킬 스위치 분기 검증용 토글 */
export function __setMonthDeltaSyncEnabledForTests(enabled: boolean): void {
  deltaSyncEnabled = enabled;
}

/** 킬 스위치 상태 조회 — 델타 기반 부가 경로(첫페인트 peek, 하이브리드 리스너)의 활성 판단용 */
export function isMonthDeltaSyncEnabled(): boolean {
  return deltaSyncEnabled;
}

/** 클라이언트-서버 시계 오차·커밋 지연 흡수용 워터마크 중첩 (5분) */
const WATERMARK_OVERLAP_MS = 5 * 60 * 1000;

/** lastFullSyncAt 이 이보다 오래되면 무조건 전체 재대조 (7일) */
const FULL_RECONCILE_INTERVAL_MS = 7 * 24 * 60 * 60 * 1000;

/** zod 버전 비종속 최소 safeParse 인터페이스 (AI_RULES: bare parse 금지) */
interface SafeParseSchema<T> {
  safeParse(data: unknown): { success: true; data: T } | { success: false; error: unknown };
}

export interface SyncMonthOptions<T> {
  /** 컬렉션 이름 (예: 'activityPlans') */
  col: string;
  orgId: string;
  /** 'YYYY-MM' */
  yearMonth: string;
  /** 캐시에서 읽은 문서 재검증용 스키마 (하나라도 실패하면 캐시 미스 → 전체 페치) */
  schema: SafeParseSchema<T>;
  /** 서버 문서 파서 (createDocParser 산출물 — Timestamp→ISO 변환 포함) */
  fromDoc: (id: string, data: Record<string, unknown>) => T;
}

/** raw Firestore 필드에서 서버 updatedAt 을 epoch ms 로 읽는다 (Timestamp만 신뢰) */
function serverUpdatedAtMs(value: unknown): number | null {
  if (value && typeof value === 'object' && typeof (value as { toMillis?: unknown }).toMillis === 'function') {
    const ms = (value as { toMillis: () => number }).toMillis();
    return Number.isFinite(ms) ? ms : null;
  }
  return null;
}

function monthRange(yearMonth: string): { startDate: string; endDate: string } {
  return { startDate: `${yearMonth}-01`, endDate: `${yearMonth}-31` };
}

function sortByDateThenId<T extends { id: string; date: string }>(docs: T[]): T[] {
  // Firestore orderBy('date') 의 결과 순서(동률 시 문서 id)와 일치시킨다
  return [...docs].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

/** syncMonthWithMeta 반환 형태 — watermark 는 지금까지 본 서버 updatedAt 최댓값(epoch ms) */
export interface SyncMonthResult<T> {
  docs: T[];
  watermark: number;
}

/** 전체 페치 + (가능하면) 캐시 교체 — 모든 폴백 경로의 종착지 */
async function fullFetch<T extends { id: string; date: string }>(
  opts: SyncMonthOptions<T>,
  { updateCache }: { updateCache: boolean },
): Promise<SyncMonthResult<T>> {
  const { startDate, endDate } = monthRange(opts.yearMonth);
  const q = query(
    collection(db, opts.col),
    where('orgId', '==', opts.orgId),
    where('date', '>=', startDate),
    where('date', '<=', endDate),
    orderBy('date'),
  );
  const snap = await getDocs(q);
  let watermark = 0;
  const docs = snap.docs.map((d) => {
    const raw = d.data();
    const ms = serverUpdatedAtMs(raw.updatedAt);
    if (ms !== null && ms > watermark) watermark = ms;
    return opts.fromDoc(d.id, raw);
  });
  if (updateCache) {
    await monthCache.setMonth(opts.col, opts.orgId, opts.yearMonth, {
      docs,
      watermark,
      lastFullSyncAt: Date.now(),
      schemaVersion: SCHEMA_VERSION,
    });
  }
  return { docs, watermark };
}

/** 캐시 엔트리의 docs 를 스키마로 재검증. 하나라도 실패하면 null (= 캐시 미스) */
function revalidateCachedDocs<T>(docs: unknown[], schema: SafeParseSchema<T>): T[] | null {
  const out: T[] = [];
  for (const raw of docs) {
    const parsed = schema.safeParse(raw);
    if (!parsed.success) return null;
    out.push(parsed.data);
  }
  return out;
}

/**
 * 조직-월 데이터를 델타 동기화로 가져온다. (절차·폴백은 파일 상단 주석 참고)
 * 반환 순서는 기존 `orderBy('date')` 쿼리와 동일 (date, 동률 시 id).
 */
export async function syncMonth<T extends { id: string; date: string }>(opts: SyncMonthOptions<T>): Promise<T[]> {
  return (await syncMonthWithMeta(opts)).docs;
}

/**
 * syncMonth 와 동일하되 워터마크(서버 updatedAt 최댓값, epoch ms)를 함께 반환한다.
 * 하이브리드 리스너(subscribeActivityRecordsByMonth)가 「워터마크 이후 변경분」만
 * 구독하는 좁은 onSnapshot 을 붙이는 데 사용한다.
 */
export async function syncMonthWithMeta<T extends { id: string; date: string }>(opts: SyncMonthOptions<T>): Promise<SyncMonthResult<T>> {
  if (!deltaSyncEnabled) {
    return fullFetch(opts, { updateCache: false });
  }

  // 1. 캐시 로드 + 문서별 Zod 재검증
  const entry = await monthCache.getMonth(opts.col, opts.orgId, opts.yearMonth);
  const cachedDocs = entry ? revalidateCachedDocs(entry.docs, opts.schema) : null;

  // 오프라인: 캐시가 있으면 동기화 없이 캐시 반환, 없으면 전체 페치 시도(SDK 캐시/실패는 기존 동작)
  if (typeof navigator !== 'undefined' && navigator.onLine === false && cachedDocs && entry) {
    return { docs: sortByDateThenId(cachedDocs), watermark: entry.watermark };
  }

  if (!entry || !cachedDocs) {
    return fullFetch(opts, { updateCache: true });
  }

  // 4. 7일 재대조: 오래된 캐시는 무조건 전체 재페치
  if (Date.now() - entry.lastFullSyncAt > FULL_RECONCILE_INTERVAL_MS) {
    return fullFetch(opts, { updateCache: true });
  }

  const { startDate, endDate } = monthRange(opts.yearMonth);

  try {
    // 2. 델타 쿼리 — 워터마크보다 5분 이전부터 다시 읽어 시계 오차를 흡수 (id 머지라 멱등)
    const deltaQ = query(
      collection(db, opts.col),
      where('orgId', '==', opts.orgId),
      where('date', '>=', startDate),
      where('date', '<=', endDate),
      where('updatedAt', '>', Timestamp.fromMillis(Math.max(0, entry.watermark - WATERMARK_OVERLAP_MS))),
    );
    const deltaSnap = await getDocs(deltaQ);

    const merged = new Map<string, T>(cachedDocs.map((d) => [d.id, d]));
    let watermark = entry.watermark;
    deltaSnap.docs.forEach((d) => {
      const raw = d.data();
      const ms = serverUpdatedAtMs(raw.updatedAt);
      if (ms !== null && ms > watermark) watermark = ms;
      merged.set(d.id, opts.fromDoc(d.id, raw));
    });

    // 3. 삭제 감지 — updatedAt 조건 없는 동일 범위의 서버 집계 개수와 대조.
    //    추가는 항상 델타가 잡으므로 (머지 수 != 서버 수) == 유령 문서 존재.
    const countQ = query(
      collection(db, opts.col),
      where('orgId', '==', opts.orgId),
      where('date', '>=', startDate),
      where('date', '<=', endDate),
    );
    const countSnap = await getCountFromServer(countQ);
    const serverCount = countSnap.data().count;

    if (serverCount !== merged.size) {
      return fullFetch(opts, { updateCache: true });
    }

    const docs = sortByDateThenId([...merged.values()]);
    await monthCache.setMonth(opts.col, opts.orgId, opts.yearMonth, {
      docs,
      watermark,
      lastFullSyncAt: entry.lastFullSyncAt,
      schemaVersion: SCHEMA_VERSION,
    });
    return { docs, watermark };
  } catch (err) {
    // 5. failed-precondition(복합 인덱스 미생성 — 콘솔 에러에 생성 링크 포함) 등
    //    어떤 실패든 전체 페치로 폴백한다 (= 기존 동작, 비용만 회귀)
    const code = err && typeof err === 'object' ? (err as { code?: unknown }).code : undefined;
    if (code === 'failed-precondition') {
      logger.error(`[monthlySync] 델타 쿼리 인덱스 누락(failed-precondition) — 전체 페치로 폴백: ${opts.col}/${opts.yearMonth}`, err);
    } else {
      logger.warn(`[monthlySync] 델타 동기화 실패 — 전체 페치로 폴백: ${opts.col}/${opts.yearMonth}`, err);
    }
    return fullFetch(opts, { updateCache: true });
  }
}

/**
 * 서버 조회 없이 월 델타 캐시(IndexedDB)만 들여다본다 — 콜드 로딩 첫페인트 전용.
 *
 * Firestore SDK 캐시(getDocsFromCache)와 달리 이 캐시는 월 단위로 통째 교체되므로
 * 「삭제된 문서가 영원히 남는 유령 문서」가 없고, 있으면 항상 그 월의 완결된 집합이다.
 * 최신성은 보장하지 않으므로 호출 측은 반드시 서버 페칭(syncMonth)으로 후속 갱신해야 한다.
 *
 * @returns 캐시 히트 시 (date, id) 정렬된 문서 배열. 킬 스위치 꺼짐·캐시 미스·
 *   스키마 재검증 실패 시 null (호출 측이 기존 getDocsFromCache 폴백을 타도록).
 */
export async function peekMonthCache<T extends { id: string; date: string }>(
  opts: Omit<SyncMonthOptions<T>, 'fromDoc'>,
): Promise<T[] | null> {
  if (!deltaSyncEnabled) return null;
  const entry = await monthCache.getMonth(opts.col, opts.orgId, opts.yearMonth);
  if (!entry) return null;
  const docs = revalidateCachedDocs(entry.docs, opts.schema);
  return docs ? sortByDateThenId(docs) : null;
}
