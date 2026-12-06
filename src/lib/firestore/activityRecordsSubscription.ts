import {
  collection, query, where, orderBy, onSnapshot, Timestamp,
} from 'firebase/firestore';
import { db } from '../firebase';
import type { ActivityRecord } from '../../types/activityRecord';
import { ActivityRecordSchema } from '../../types/activityRecord';
import { logger } from '../logger';
import { localCache } from '../localCache';
import { syncMonthWithMeta, isMonthDeltaSyncEnabled, type SyncMonthResult } from './monthlySync';
import { COL, fromDoc, sortForDisplay } from './activityRecordsShared';

/** 레거시 풀 리스너 — 월 전체를 구독한다 (하이브리드 실패 시 폴백 / 킬 스위치 꺼짐용) */
function subscribeFullMonthSnapshot(
  orgId: string,
  yearMonth: string,
  onUpdate: (records: ActivityRecord[]) => void
): () => void {
  const startDate = `${yearMonth}-01`;
  const endDate = `${yearMonth}-31`;
  // ⚠️ orderBy('beneficiaryName') 을 쓰지 않는다. Firestore 는 정렬 필드가 **없는 문서를
  // 결과에서 통째로 제외**하므로, beneficiaryName 이 빠진 기록(스키마 도입 전 문서 등)이
  // 실시간 목록에서만 조용히 사라진다 — 집계·삭제 가드는 그 문서를 세기 때문에
  // "화면엔 없는데 지워지지도 않는" 상태가 된다. 표시 순서는 sortForDisplay 가 맞춘다.
  // (orderBy('date') 는 남긴다 — date 범위 필터가 이미 그 필드 없는 문서를 배제한다)
  const q = query(
    collection(db, COL),
    where('orgId', '==', orgId),
    where('date', '>=', startDate),
    where('date', '<=', endDate),
    orderBy('date')
  );

  const cacheKey = `activityRecords_${orgId}_${yearMonth}`;
  const unsubscribe = onSnapshot(q, snap => {
    const records = sortForDisplay(snap.docs.map(d => fromDoc(d.id, d.data())));
    localCache.invalidate(cacheKey);
    onUpdate(records);
  }, error => {
    console.error('[ActivityRecords] Snapshot error:', error);
  });
  return unsubscribe;
}

/** 워터마크 이후만 구독하는 좁은 리스너의 시계 오차 흡수 중첩 (monthlySync 와 동일 취지) */
const LISTENER_WATERMARK_OVERLAP_MS = 5 * 60 * 1000;
/** 타기기 「삭제」 반영용 주기 재대조 간격 — 추가·수정은 좁은 리스너가 실시간으로 잡는다 */
const RECONCILE_INTERVAL_MS = 5 * 60 * 1000;
/** 탭 복귀(visibilitychange) 재대조의 최소 간격 (연타 방지) */
const MIN_RECONCILE_GAP_MS = 30 * 1000;
/** 같은 기기 mutation(localCache 무효화) 후 재동기화 디바운스 — 일괄 쓰기를 1회로 합친다 */
const MUTATION_RESYNC_DEBOUNCE_MS = 400;

/**
 * 월별 활동기록 실시간 리스너 (하이브리드 델타 구독).
 *
 * 기존: 월 전체 onSnapshot — 화면 진입(콜드)마다 그 달 문서 수만큼 과금 read.
 * 변경: ① syncMonth 델타 동기화로 첫 화면을 그리고(변경분 + 집계 약간만 읽음),
 *       ② 「updatedAt > 워터마크」 좁은 onSnapshot 을 붙인다 — 직원 기록 제출 등
 *          추가·수정은 기존과 동일하게 즉시 반영된다.
 *       ③ 삭제 반영: 같은 기기 mutation 은 localCache 무효화 구독으로 ~0.4초 내
 *          재동기화하고, 다른 기기의 삭제는 주기 재대조(5분)·탭 복귀 시 잡는다.
 *          (좁은 리스너 밖의 옛 문서 삭제는 이벤트가 오지 않는다 — 유일한 트레이드오프)
 * 어떤 단계든 실패하면 레거시 풀 리스너로 폴백한다 (= 기존 동작, 비용만 회귀).
 */
export function subscribeActivityRecordsByMonth(
  orgId: string,
  yearMonth: string,
  onUpdate: (records: ActivityRecord[]) => void
): () => void {
  if (!isMonthDeltaSyncEnabled()) {
    return subscribeFullMonthSnapshot(orgId, yearMonth, onUpdate);
  }

  const startDate = `${yearMonth}-01`;
  const endDate = `${yearMonth}-31`;
  const syncOpts = { col: COL, orgId, yearMonth, schema: ActivityRecordSchema, fromDoc };

  let disposed = false;
  let fallbackUnsub: (() => void) | null = null;
  let snapshotUnsub: (() => void) | null = null;
  let cacheUnsub: (() => void) | null = null;
  let intervalId: ReturnType<typeof setInterval> | null = null;
  let debounceId: ReturnType<typeof setTimeout> | null = null;
  let visHandler: (() => void) | null = null;

  const byId = new Map<string, ActivityRecord>();
  let lastSyncAt = 0;
  let syncing = false;
  let resyncQueued = false;

  const emit = () => onUpdate(sortForDisplay([...byId.values()]));

  const teardownHybrid = () => {
    if (snapshotUnsub) { snapshotUnsub(); snapshotUnsub = null; }
    if (cacheUnsub) { cacheUnsub(); cacheUnsub = null; }
    if (intervalId !== null) { clearInterval(intervalId); intervalId = null; }
    if (debounceId !== null) { clearTimeout(debounceId); debounceId = null; }
    if (visHandler && typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', visHandler);
      visHandler = null;
    }
  };

  const fallbackToFullListener = () => {
    if (disposed || fallbackUnsub) return;
    teardownHybrid();
    fallbackUnsub = subscribeFullMonthSnapshot(orgId, yearMonth, onUpdate);
  };

  /**
   * 동기화 결과로 로컬 맵을 교체하되, 동기화가 서버를 읽는 사이 좁은 리스너로 먼저
   * 도착한 「워터마크보다 새로운」 문서는 보존한다. (동기화 직후 삭제된 신규 문서가
   * 결과에 남는 극단 레이스는 다음 재동기화가 자연 치유한다)
   */
  const applySyncResult = (result: SyncMonthResult<ActivityRecord>) => {
    const newer = [...byId.values()].filter(r => {
      const ms = Date.parse(r.updatedAt || '');
      return Number.isFinite(ms) && ms > result.watermark;
    });
    byId.clear();
    result.docs.forEach(r => byId.set(r.id, r));
    newer.forEach(r => byId.set(r.id, r));
  };

  const resync = async () => {
    if (disposed || fallbackUnsub) return;
    // 오프라인 중에는 재동기화하지 않는다 — 캐시(서버 기준)로 상태를 덮으면
    // 큐잉된 로컬 변경의 낙관적 UI 반영(useActivityRecordModal 의 setRecords)이
    // 사라진다. 재접속 후의 주기/탭복귀 재동기화가 정합성을 회복한다.
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
    if (syncing) { resyncQueued = true; return; }
    syncing = true;
    try {
      const result = await syncMonthWithMeta<ActivityRecord>(syncOpts);
      if (disposed || fallbackUnsub) return;
      lastSyncAt = Date.now();
      applySyncResult(result);
      emit();
    } catch (error) {
      logger.error('[ActivityRecords] 하이브리드 재동기화 실패 — 풀 리스너로 폴백:', error);
      fallbackToFullListener();
    } finally {
      syncing = false;
      if (resyncQueued && !disposed && !fallbackUnsub) {
        resyncQueued = false;
        void resync();
      }
    }
  };

  const attachNarrowListener = (watermark: number) => {
    const q = query(
      collection(db, COL),
      where('orgId', '==', orgId),
      where('date', '>=', startDate),
      where('date', '<=', endDate),
      where('updatedAt', '>', Timestamp.fromMillis(Math.max(0, watermark - LISTENER_WATERMARK_OVERLAP_MS)))
    );
    snapshotUnsub = onSnapshot(q, snap => {
      if (disposed) return;
      let changed = false;
      snap.docChanges().forEach(ch => {
        if (ch.type === 'removed') {
          // 좁은 집합 안의 문서가 삭제되거나 월 밖으로 날짜가 이동한 경우
          if (byId.delete(ch.doc.id)) changed = true;
          return;
        }
        byId.set(ch.doc.id, fromDoc(ch.doc.id, ch.doc.data()));
        changed = true;
      });
      if (changed) emit();
    }, error => {
      logger.error('[ActivityRecords] 좁은 리스너 오류 — 풀 리스너로 폴백:', error);
      fallbackToFullListener();
    });
  };

  const scheduleMutationResync = () => {
    if (disposed || fallbackUnsub) return;
    if (debounceId !== null) clearTimeout(debounceId);
    debounceId = setTimeout(() => {
      debounceId = null;
      void resync();
    }, MUTATION_RESYNC_DEBOUNCE_MS);
  };

  void (async () => {
    try {
      const result = await syncMonthWithMeta<ActivityRecord>(syncOpts);
      if (disposed) return;
      lastSyncAt = Date.now();
      applySyncResult(result);
      emit();

      attachNarrowListener(result.watermark);
      // 같은 기기(탭)의 CRUD 는 localCache.invalidatePrefix('activityRecords_') 를 부르므로
      // 이를 구독해 삭제까지 즉시(디바운스 후) 반영한다. 재동기화는 localCache 를 건드리지
      // 않으므로 루프가 생기지 않는다.
      cacheUnsub = localCache.subscribe(`activityRecords_${orgId}_${yearMonth}`, scheduleMutationResync);
      intervalId = setInterval(() => {
        if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
        void resync();
      }, RECONCILE_INTERVAL_MS);
      if (typeof document !== 'undefined') {
        visHandler = () => {
          if (document.visibilityState === 'visible' && Date.now() - lastSyncAt > MIN_RECONCILE_GAP_MS) {
            void resync();
          }
        };
        document.addEventListener('visibilitychange', visHandler);
      }
    } catch (error) {
      logger.error('[ActivityRecords] 하이브리드 구독 초기화 실패 — 풀 리스너로 폴백:', error);
      fallbackToFullListener();
    }
  })();

  return () => {
    disposed = true;
    teardownHybrid();
    if (fallbackUnsub) { fallbackUnsub(); fallbackUnsub = null; }
  };
}
