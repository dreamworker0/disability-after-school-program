import {
  collection, doc, getDocs, getDoc, addDoc, updateDoc,
  query, where, serverTimestamp, deleteField
} from 'firebase/firestore';
import { db } from '../firebase';
import type { Beneficiary, BeneficiaryFormData } from '../../types/beneficiary';
import { BeneficiarySchema, BeneficiaryFormDataSchema } from '../../types/beneficiary';
import { localCache } from '../localCache';
import { createDocParser } from './parseDoc';
import { logger } from '../logger';
import { assertBeneficiaryDeletable } from './beneficiaryDeletionGuard';
import { CASCADE_BENEFICIARY_REFERENCES } from './beneficiaryReferences';

const COL = 'beneficiaries';

// 모든 필드 변환·검증·폴백은 BeneficiarySchema 가 담당한다(Timestamp→ISO 변환,
// 필드별 .catch 폴백 포함). 여기서는 raw 데이터를 그대로 스키마에 통과시킨다.
const fromDoc = createDocParser(BeneficiarySchema, 'Beneficiary');

export async function getBeneficiaries(orgId: string): Promise<Beneficiary[]> {
  const cacheKey = `${COL}_${orgId}`;
  return localCache.getOrFetch(cacheKey, async () => {
    // ⚠️ orderBy('name') 을 쓰지 않는다. Firestore 는 정렬 필드가 **없는 문서를 결과에서
    // 통째로 제외**하므로, name 필드가 빠진 이용자 문서(레거시·일괄 업로드 유입 등)가
    // 목록에서 조용히 사라진다. 그 상태에서는 이름 조회가 실패해 화면에 문서 ID가
    // 노출되고(원래 신고된 증상), 삭제 가드는 그 이용자를 "존재하지 않음"으로 오판해
    // 멀쩡한 반별 매칭을 고아로 분류한다. 정렬은 클라이언트에서 한다.
    // (스키마의 name .catch 폴백은 문서가 반환된 *이후*에만 동작해 이 경우를 못 막는다)
    const q = query(
      collection(db, COL),
      where('orgId', '==', orgId)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map(d => fromDoc(d.id, d.data()))
      .sort((a, b) => a.name.localeCompare(b.name, 'ko'));
  }, 60000); // 1분 캐시
}

export async function getBeneficiary(orgId: string, id: string): Promise<Beneficiary | null> {
  const snap = await getDoc(doc(db, COL, id));
  if (!snap.exists()) return null;
  const beneficiary = fromDoc(snap.id, snap.data());
  // 방어적 조직 격리: firestore.rules 가 1차로 교차조직 읽기를 차단하지만,
  // 규칙이 변경/회귀하더라도 코드 레벨에서 다른 기관 문서가 새어 나가지 않도록 재확인한다.
  if (beneficiary.orgId !== orgId) {
    logger.warn(`[org-isolation] getBeneficiary: orgId 불일치 (요청=${orgId}, 문서=${beneficiary.orgId}, id=${id})`);
    return null;
  }
  return beneficiary;
}

export async function addBeneficiary(orgId: string, data: BeneficiaryFormData): Promise<string> {
  const parsedData = BeneficiaryFormDataSchema.parse(data);
  // Firestore는 undefined 값을 허용하지 않으므로 제거
  const cleanData = Object.fromEntries(
    Object.entries(parsedData).filter(([, v]) => v !== undefined)
  );

  const fullHistory = data.history || [];
  const sortedHistory = [...fullHistory].sort((a, b) => {
    const monthCompare = b.appliedYearMonth.localeCompare(a.appliedYearMonth);
    if (monthCompare !== 0) return monthCompare;
    return (b.updatedAt || '').localeCompare(a.updatedAt || '');
  });
  const cachedHistory = sortedHistory.slice(0, 5);
  cleanData.history = cachedHistory;

  const ref = await addDoc(collection(db, COL), {
    ...cleanData,
    orgId,
    assignedStaffUids: data.assignedStaffUids || [],
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  // 서브컬렉션 hourHistories에 전체 이력 저장
  const { writeBatch } = await import('firebase/firestore');
  const batch = writeBatch(db);
  for (const h of sortedHistory) {
    const docRef = doc(db, `${COL}/${ref.id}/hourHistories`, h.appliedYearMonth);
    batch.set(docRef, { ...h, orgId });
  }
  await batch.commit();

  localCache.invalidatePrefix(`${COL}_${orgId}`);
  return ref.id;
}

export async function updateBeneficiary(id: string, data: Partial<BeneficiaryFormData>): Promise<void> {
  const parsedData = BeneficiaryFormDataSchema.partial().parse(data);
  // undefined 값 제거, 빈 문자열(미지정) 필드는 Firestore 필드 삭제
  const cleanData: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(parsedData)) {
    if (v === undefined) {
      // emoji가 undefined면 Firestore 필드 삭제 (초기화)
      if (k === 'emoji') cleanData[k] = deleteField();
      continue;
    }
    cleanData[k] = v;
  }

  // history 필드가 수정 사항에 있으면 최신 5개 캐싱 및 서브컬렉션 동기화
  if (data.history) {
    const sortedHistory = [...data.history].sort((a, b) => {
      const monthCompare = b.appliedYearMonth.localeCompare(a.appliedYearMonth);
      if (monthCompare !== 0) return monthCompare;
      return (b.updatedAt || '').localeCompare(a.updatedAt || '');
    });
    const cachedHistory = sortedHistory.slice(0, 5);
    cleanData.history = cachedHistory;

    // 서브컬렉션용 orgId 획득
    const benDoc = await getDoc(doc(db, COL, id));
    const orgId = benDoc.exists() ? benDoc.data().orgId : '';

    if (orgId) {
      const { writeBatch } = await import('firebase/firestore');
      const batch = writeBatch(db);
      for (const h of sortedHistory) {
        const docRef = doc(db, `${COL}/${id}/hourHistories`, h.appliedYearMonth);
        batch.set(docRef, { ...h, orgId });
      }
      await batch.commit();
    }
  }

  await updateDoc(doc(db, COL, id), {
    ...cleanData,
    updatedAt: serverTimestamp(),
  });
  localCache.invalidatePrefix(`${COL}_`);
}

/**
 * 이용자 삭제.
 *
 * 순서가 곧 안전장치다:
 *   ① 보존 대상 참조(활동기록 등) 확인 — 있으면 삭제 자체를 막는다
 *   ② 종속 참조(활동계획·월별활동·반별매칭) 정리
 *   ③ 서브컬렉션 + 이용자 문서 삭제
 *
 * 어느 단계에서 실패해도 이용자 문서는 남으므로 그대로 다시 시도할 수 있다.
 * 반대 순서였다면 중간 실패 시 부모 없는 고아가 영구히 남는다.
 *
 * 참조 목록은 `beneficiaryReferences.ts` 한 곳에만 있다 — 새 컬렉션이 이용자를
 * 참조하게 되면 거기에만 추가하면 이 함수와 진단 스크립트가 함께 갱신된다.
 *
 * @throws {BeneficiaryDeletionBlockedError} 활동기록 등 보존 대상이 남아 있을 때
 * @throws {BeneficiaryDeletionCheckFailedError} 참조 확인에 실패했을 때
 */
export async function deleteBeneficiary(id: string, orgId: string): Promise<void> {
  // ① 삭제 가능 여부 확인 (fail-closed)
  await assertBeneficiaryDeletable(orgId, id);

  // ② 종속 참조 정리
  for (const ref of CASCADE_BENEFICIARY_REFERENCES) {
    await deleteDocsReferencing(ref.collection, ref.orgField, ref.field, orgId, id);
    localCache.invalidatePrefix(`${ref.collection}_${orgId}`);
  }

  // ③ 서브컬렉션 hourHistories 데이터 일괄 삭제 후 부모 삭제
  //
  // ⚠️ where('orgId') 필터는 성능 최적화가 아니라 **규칙 통과 조건**이다.
  // hourHistories 규칙은 `isOrgMember(resource.data.orgId)` 로 문서 필드를 보는데,
  // list 평가에는 resource 가 없어 필터 없는 나열은 통째로 거부된다
  // ("Property orgId is undefined on object. for 'list'"). 등가 필터를 붙여야
  // 규칙이 쿼리만 보고 통과 여부를 판정할 수 있다.
  // 필터를 빼면 이 단계에서 permission-denied 가 나고, ② 캐스케이드는 이미 지워진
  // 뒤라 이용자 문서만 남은 채 재시도해도 같은 지점에서 막힌다.
  const subColRef = collection(db, `${COL}/${id}/hourHistories`);
  const snapshot = await getDocs(query(subColRef, where('orgId', '==', orgId)));
  const { writeBatch } = await import('firebase/firestore');
  const batch = writeBatch(db);
  snapshot.docs.forEach(doc => {
    batch.delete(doc.ref);
  });
  batch.delete(doc(db, COL, id));
  await batch.commit();
  localCache.invalidatePrefix(`${COL}_`);
}

/** 특정 이용자를 참조하는 문서를 한 컬렉션에서 모두 삭제한다. */
async function deleteDocsReferencing(
  collectionName: string,
  orgField: string,
  refField: string,
  orgId: string,
  beneficiaryId: string
): Promise<void> {
  const snap = await getDocs(query(
    collection(db, collectionName),
    where(orgField, '==', orgId),
    where(refField, '==', beneficiaryId)
  ));
  if (snap.empty) return;

  const { writeBatch } = await import('firebase/firestore');
  // 활동계획은 이용자당 수백 건까지 쌓일 수 있으므로 배치 한도(500) 미만으로 청킹한다.
  for (let i = 0; i < snap.docs.length; i += 450) {
    const batch = writeBatch(db);
    snap.docs.slice(i, i + 450).forEach(d => batch.delete(d.ref));
    await batch.commit();
  }
}
