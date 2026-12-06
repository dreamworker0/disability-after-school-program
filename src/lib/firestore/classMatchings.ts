import { collection, doc, getDocs, query, where, deleteDoc, runTransaction, serverTimestamp } from 'firebase/firestore';
import { db } from '../firebase';
import { ClassMatchingSchema, type ClassMatching } from '../../types/classMatching';
import { fromFirestore } from '../../schemas/common';
import { localCache } from '../localCache';

const COLLECTION_NAME = 'classMatchings';

export async function getClassMatchings(organizationId: string, yearMonth: string): Promise<ClassMatching[]> {
  const cacheKey = `${COLLECTION_NAME}_${organizationId}_${yearMonth}`;
  return localCache.getOrFetch(cacheKey, async () => {
    const q = query(
      collection(db, COLLECTION_NAME),
      where('organizationId', '==', organizationId),
      where('yearMonth', '==', yearMonth)
    );
    const snapshot = await getDocs(q);
    return snapshot.docs.map(doc => fromFirestore(doc, ClassMatchingSchema));
  }, 60000);
}

export async function saveClassMatchings(organizationId: string, matchings: ClassMatching[]): Promise<void> {
  // 간단하게 일괄 처리를 위해 batch를 사용할 수 있지만, 여기서는 setDoc과 deleteDoc을 조합하거나
  // 편의상 넘어온 matchings를 각각 upsert.
  // 주의: 삭제된 항목 동기화가 필요하면 기존 항목을 가져와서 비교해야 함.
  
  const { writeBatch } = await import('firebase/firestore');
  const wb = writeBatch(db);

  for (const match of matchings) {
    if (!match.id) {
      match.id = doc(collection(db, COLLECTION_NAME)).id;
    }
    const docRef = doc(db, COLLECTION_NAME, match.id);
    // organizationId 는 페이로드 신뢰 대신 함수 인자(신뢰된 값)로 강제 — 교차 기관 오염 방지(rules 방어와 이중화)
    wb.set(docRef, { ...match, organizationId });
  }

  await wb.commit();
  localCache.invalidatePrefix(`${COLLECTION_NAME}_${organizationId}`);
}

export async function saveClassMatchingsAndGroups(
  organizationId: string,
  matchings: ClassMatching[],
  deletedMatchingIds: string[],
  groups: string[],
  groupHistory: { yearMonth: string; groups: string[] }[]
): Promise<void> {
  const orgRef = doc(db, 'organizations', organizationId);

  await runTransaction(db, async (transaction) => {
    // 1. 반 정보 업데이트 (organizations 문서)
    transaction.update(orgRef, {
      beneficiaryGroups: groups,
      groupHistory: groupHistory,
      updatedAt: serverTimestamp(),
    });

    // 2. 삭제 대상 매칭 제거
    for (const delId of deletedMatchingIds) {
      const docRef = doc(db, COLLECTION_NAME, delId);
      transaction.delete(docRef);
    }

    // 3. 신규 및 수정 매칭 저장
    for (const match of matchings) {
      let matchId = match.id;
      if (!matchId || matchId.startsWith('temp-')) {
        matchId = doc(collection(db, COLLECTION_NAME)).id;
      }
      const docRef = doc(db, COLLECTION_NAME, matchId);
      // organizationId 는 함수 인자(신뢰된 값)로 강제 — 교차 기관 오염 방지
      const toSave = { ...match, id: matchId, organizationId };
      transaction.set(docRef, toSave);
    }
  });

  localCache.invalidatePrefix(`${COLLECTION_NAME}_${organizationId}`);
  localCache.invalidatePrefix(`organizations_${organizationId}`);
}

export async function deleteClassMatching(id: string): Promise<void> {
  await deleteDoc(doc(db, COLLECTION_NAME, id));
  localCache.invalidatePrefix(`${COLLECTION_NAME}_`);
}
