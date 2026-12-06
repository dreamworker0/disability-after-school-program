import {
  collection, doc, getDocs, query, where, writeBatch,
  type DocumentReference, type DocumentData,
} from 'firebase/firestore';
import { db } from '../firebase';

/**
 * "2개 필드 조합이 같은 기존 문서를 삭제하고 새 문서로 교체"하는 공통 배치 로직.
 *
 * `uploadActivityRecordsBatch`(activityRecords.ts)와 `uploadExcelActivityPlansBatch`(activityPlans.ts)가
 * 각각 복제하던 "키 수집 → 기존 문서 조회 → 삭제+삽입 작업 구성 → 450개 청크 커밋" 스켈레톤을 한 곳으로 모은다.
 * 컬렉션별로 다른 부분(키 필드/페이로드/필터)만 콜백으로 주입한다. 커밋 후 캐시 처리·반환값은 호출측에 남긴다.
 *
 * @param col 컬렉션명
 * @param orgId 조직 ID — where('orgId','==',orgId) 로 격리
 * @param items 업로드할 원본 아이템들 (삽입 순서 보존)
 * @param opts.keyFields 교체 판정에 쓸 두 필드명 (예: ['date','beneficiaryId'])
 * @param opts.keyOf   아이템에서 [f1값, f2값] 을 뽑는다. null 이면 교체키 수집에서 제외(해당 조합의 기존 문서는 유지)
 * @param opts.buildDoc set 할 문서 페이로드를 만든다. null 이면 그 아이템 저장 생략
 */
export async function replaceByKeyPairsBatch<T>(
  col: string,
  orgId: string,
  items: T[],
  opts: {
    keyFields: [string, string];
    keyOf: (item: T) => [string, string] | null;
    buildDoc: (item: T) => DocumentData | null;
  },
): Promise<void> {
  const [field1, field2] = opts.keyFields;

  // 1. 교체 대상 키(2필드 조합) 수집 — 중복 제거
  const uniquePairs = new Map<string, [string, string]>();
  for (const item of items) {
    const key = opts.keyOf(item);
    if (key) uniquePairs.set(`${key[0]}_${key[1]}`, key);
  }

  // 2. 기존 문서 조회 (조합별) — 서로 독립인 쿼리이므로 병렬 실행한다.
  //    대형 업로드에서 조합 수만큼 직렬 왕복하면 수십 초가 걸리므로, 연결 폭주를 피할
  //    수준(20개)씩 청크로 나눠 Promise.all 한다. (순서는 Promise.all이 보존 → 결과 동일)
  const docsToDelete: DocumentReference[] = [];
  const pairs = [...uniquePairs.values()];
  const LOOKUP_CHUNK = 20;
  for (let i = 0; i < pairs.length; i += LOOKUP_CHUNK) {
    const snaps = await Promise.all(
      pairs.slice(i, i + LOOKUP_CHUNK).map(([v1, v2]) => getDocs(query(
        collection(db, col),
        where('orgId', '==', orgId),
        where(field1, '==', v1),
        where(field2, '==', v2),
      )))
    );
    snaps.forEach(snap => snap.docs.forEach(d => docsToDelete.push(d.ref)));
  }

  // 3. 삭제 + 삽입 작업 목록 구성 (삭제 먼저)
  const operations: { type: 'delete' | 'set'; ref: DocumentReference; data?: DocumentData }[] = [];
  docsToDelete.forEach(ref => operations.push({ type: 'delete', ref }));
  for (const item of items) {
    const data = opts.buildDoc(item);
    if (data) operations.push({ type: 'set', ref: doc(collection(db, col)), data });
  }

  // 4. Firestore 배치 제한(500)을 고려하여 450개씩 커밋
  const CHUNK_SIZE = 450;
  for (let i = 0; i < operations.length; i += CHUNK_SIZE) {
    const chunk = operations.slice(i, i + CHUNK_SIZE);
    const batch = writeBatch(db);
    chunk.forEach(op => {
      if (op.type === 'delete') batch.delete(op.ref);
      else batch.set(op.ref, op.data as DocumentData);
    });
    await batch.commit();
  }
}
