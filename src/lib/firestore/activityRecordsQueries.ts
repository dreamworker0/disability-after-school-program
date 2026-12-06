import {
  collection, doc, getDoc, getDocs, getDocsFromCache,
  query, where, orderBy, getCountFromServer, limit, startAfter, QueryDocumentSnapshot,
} from 'firebase/firestore';
import { db } from '../firebase';
import type { ActivityRecord } from '../../types/activityRecord';
import { ActivityRecordSchema } from '../../types/activityRecord';
import { logger } from '../logger';
import { localCache } from '../localCache';
import { syncMonth, peekMonthCache } from './monthlySync';
import { COL, fromDoc, sortForDisplay } from './activityRecordsShared';

/**
 * 월별 이용자 활동기록 조회 (기관 전체).
 * @param opts.fromCache true 면 서버를 거치지 않고 로컬 캐시에서만 읽는다 (콜드 로딩 첫페인트용).
 *   월 델타 캐시(IndexedDB)를 우선 사용한다 — 월 단위 통째 교체라 유령 문서가 없다.
 *   미스 시 Firestore SDK 캐시(getDocsFromCache)로 폴백하고, 거기에도 없으면 빈 배열.
 */
export async function getActivityRecordsByMonth(orgId: string, yearMonth: string, opts?: { fromCache?: boolean }): Promise<ActivityRecord[]> {
  if (opts?.fromCache) {
    const peeked = await peekMonthCache<ActivityRecord>({ col: COL, orgId, yearMonth, schema: ActivityRecordSchema });
    if (peeked) return sortForDisplay(peeked);
    const startDate = `${yearMonth}-01`;
    const endDate = `${yearMonth}-31`;
    // orderBy('beneficiaryName') 은 쓰지 않는다 — 정렬 필드가 없는 문서를 결과에서 통째로
    // 빼기 때문에 그 필드가 빠진 레거시 기록이 목록에서만 사라진다.
    // (자세한 배경은 activityRecordsSubscription.ts 주석) 순서는 sortForDisplay 가 맞춘다.
    const q = query(
      collection(db, COL),
      where('orgId', '==', orgId),
      where('date', '>=', startDate),
      where('date', '<=', endDate),
      orderBy('date')
    );
    const snap = await getDocsFromCache(q);
    return sortForDisplay(snap.docs.map(d => fromDoc(d.id, d.data())));
  }

  const cacheKey = `activityRecords_${orgId}_${yearMonth}`;
  return localCache.getOrFetch(cacheKey, async () => {
    // 서버 경로는 monthlySync.syncMonth 델타 동기화를 탄다 — 재진입 시 「변경분 + 집계 약간」만 읽고,
    // 인덱스 누락 등 실패 시 전체 페치로 자동 폴백한다(= 기존 동작). activityPlans 와 동일 패턴.
    // syncMonth 는 (date, id) 순으로 반환하므로, 기존 (date, beneficiaryName) 표시 순서를 유지하기 위해 재정렬한다.
    const records = await syncMonth<ActivityRecord>({ col: COL, orgId, yearMonth, schema: ActivityRecordSchema, fromDoc });
    return sortForDisplay(records);
  }, 60000);
}

/** 특정 직원의 월별 활동기록 조회 (내 일지) */
export async function getMonthlyMyActivityRecords(orgId: string, uid: string, yearMonth: string): Promise<ActivityRecord[]> {
  const startDate = `${yearMonth}-01`;
  const endDate = `${yearMonth}-31`;
  const q = query(
    collection(db, COL),
    where('orgId', '==', orgId),
    where('createdBy', '==', uid),
    where('date', '>=', startDate),
    where('date', '<=', endDate),
    orderBy('date', 'desc')
  );
  const snap = await getDocs(q);
  return snap.docs.map(d => fromDoc(d.id, d.data()));
}

/** 특정 이용자 활동기록 조회 */
export async function getActivityRecordsByBeneficiary(
  orgId: string, beneficiaryId: string, yearMonth: string
): Promise<ActivityRecord[]> {
  const startDate = `${yearMonth}-01`;
  const endDate = `${yearMonth}-31`;
  const q = query(
    collection(db, COL),
    where('orgId', '==', orgId),
    where('beneficiaryId', '==', beneficiaryId),
    where('date', '>=', startDate),
    where('date', '<=', endDate),
    orderBy('date')
  );
  const snap = await getDocs(q);
  return snap.docs.map(d => fromDoc(d.id, d.data()));
}

/** 단건 활동기록 조회 (충돌 발생 시 최신본 재로드 등에 사용) */
export async function getActivityRecordById(orgId: string, id: string): Promise<ActivityRecord | null> {
  const snap = await getDoc(doc(db, COL, id));
  if (!snap.exists()) return null;
  const record = fromDoc(snap.id, snap.data());
  // 방어적 조직 격리: firestore.rules 가 1차로 교차조직 읽기를 차단하지만,
  // 규칙이 변경/회귀하더라도 코드 레벨에서 다른 기관 문서가 새어 나가지 않도록 재확인한다.
  if (record.orgId !== orgId) {
    logger.warn(`[org-isolation] getActivityRecordById: orgId 불일치 (요청=${orgId}, 문서=${record.orgId}, id=${id})`);
    return null;
  }
  return record;
}

/** 오늘 등록된 활동기록 건수 조회 (쿼리 최적화) */
export async function getTodayActivityCount(orgId: string): Promise<number> {
  const today = new Date();
  const year = today.getFullYear();
  const month = String(today.getMonth() + 1).padStart(2, '0');
  const date = String(today.getDate()).padStart(2, '0');
  const todayStr = `${year}-${month}-${date}`;

  const q = query(
    collection(db, COL),
    where('orgId', '==', orgId),
    where('date', '==', todayStr)
  );

  const snap = await getCountFromServer(q);
  return snap.data().count;
}

/** 최근 활동기록 조회 (대시보드 위젯용) */
export async function getRecentActivityRecords(orgId: string, limitCount = 5): Promise<ActivityRecord[]> {
  const q = query(
    collection(db, COL),
    where('orgId', '==', orgId),
    orderBy('createdAt', 'desc'),
    limit(limitCount)
  );
  const snap = await getDocs(q);
  return snap.docs.map(d => fromDoc(d.id, d.data()));
}

/**
 * 특정 날짜에 대한 이용자 목록의 활동기록 전체 조회 (반 공유용)
 * Firestore 'in' 쿼리는 최대 10개 제한이므로 청크 분할 처리
 */
export async function getActivityRecordsByBeneficiariesAndDate(
  orgId: string,
  beneficiaryIds: string[],
  dateStr: string
): Promise<ActivityRecord[]> {
  if (beneficiaryIds.length === 0) return [];

  const CHUNK_SIZE = 10;
  const chunks: string[][] = [];
  for (let i = 0; i < beneficiaryIds.length; i += CHUNK_SIZE) {
    chunks.push(beneficiaryIds.slice(i, i + CHUNK_SIZE));
  }

  const results = await Promise.all(
    chunks.map(chunk => {
      const q = query(
        collection(db, COL),
        where('orgId', '==', orgId),
        where('beneficiaryId', 'in', chunk),
        where('date', '==', dateStr),
        orderBy('createdAt', 'asc')
      );
      return getDocs(q).then(snap => snap.docs.map(d => fromDoc(d.id, d.data())));
    })
  );

  return results.flat();
}

/** 대시보드 액션 아이템용: 관리자 확인 대기 중인(pending_review) 기록 조회 */
export async function getPendingReviewRecords(orgId: string): Promise<ActivityRecord[]> {
  const q = query(
    collection(db, COL),
    where('orgId', '==', orgId),
    where('status', '==', 'pending_review'),
    orderBy('createdAt', 'desc'),
    limit(50) // 너무 많으면 화면이 길어지므로 50개 제한
  );
  const snap = await getDocs(q);
  return snap.docs.map(d => fromDoc(d.id, d.data()));
}

/** 대시보드 모니터링용: 오늘 생성된/해당되는 활동 기록 전체 조회 */
export async function getTodayActivities(orgId: string): Promise<ActivityRecord[]> {
  const today = new Date();
  const year = today.getFullYear();
  const month = String(today.getMonth() + 1).padStart(2, '0');
  const date = String(today.getDate()).padStart(2, '0');
  const todayStr = `${year}-${month}-${date}`;

  const q = query(
    collection(db, COL),
    where('orgId', '==', orgId),
    where('date', '==', todayStr),
    orderBy('createdAt', 'desc')
  );
  const snap = await getDocs(q);
  return snap.docs.map(d => fromDoc(d.id, d.data()));
}

/**
 * 대형 기관 목록 조회용 커서 기반 페이지네이션 함수
 * 월간 달력이 아닌 순수 목록형 뷰(예: 월간 활동 기록 목록)에서 사용
 */
export async function getActivityRecordsPaginated(
  orgId: string,
  yearMonth: string,
  pageSize: number,
  lastDoc: QueryDocumentSnapshot | null
): Promise<{ records: ActivityRecord[], lastVisible: QueryDocumentSnapshot | null }> {
  let q;
  if (lastDoc) {
    q = query(
      collection(db, COL),
      where('orgId', '==', orgId),
      where('yearMonth', '==', yearMonth),
      orderBy('createdAt', 'desc'),
      startAfter(lastDoc),
      limit(pageSize)
    );
  } else {
    q = query(
      collection(db, COL),
      where('orgId', '==', orgId),
      where('yearMonth', '==', yearMonth),
      orderBy('createdAt', 'desc'),
      limit(pageSize)
    );
  }

  const snap = await getDocs(q);
  const records = snap.docs.map(d => fromDoc(d.id, d.data()));
  const lastVisible = snap.docs.length > 0 ? snap.docs[snap.docs.length - 1] : null;

  return { records, lastVisible };
}
