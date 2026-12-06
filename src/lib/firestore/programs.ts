import {
  collection, doc, getDocs, addDoc, updateDoc, deleteDoc,
  query, where, serverTimestamp, writeBatch, getCountFromServer, limit
} from 'firebase/firestore';
import { db } from '../firebase';
import type { Program, ProgramFormData } from '../../types/program';
import { ProgramSchema, ProgramFormDataSchema } from '../../types/program';
import { logger } from '../logger';
import { createDocParser } from './parseDoc';
import { localCache } from '../localCache';

const COL = 'programs';

// Timestamp→ISO 변환 및 필드별 폴백은 ProgramSchema 가 담당한다.
const fromDoc = createDocParser(ProgramSchema, 'Program');

export async function getPrograms(orgId: string): Promise<Program[]> {
  // fetchMonthlyOrgData 등에서 월 화면 진입마다 호출되므로 60초 캐시로 프로그램 풀스캔을 줄인다.
  return localCache.getOrFetch(`${COL}_${orgId}`, async () => {
    const q = query(
      collection(db, COL),
      where('orgId', '==', orgId)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map(d => fromDoc(d.id, d.data()))
      .sort((a, b) => {
        if (a.mainCategory !== b.mainCategory) return a.mainCategory.localeCompare(b.mainCategory);
        if (a.midCategory !== b.midCategory) return a.midCategory.localeCompare(b.midCategory);
        return a.subCategory.localeCompare(b.subCategory);
      });
  }, 60000);
}

export async function addProgram(orgId: string, data: ProgramFormData): Promise<string> {
  const parsedData = ProgramFormDataSchema.parse(data);
  const ref = await addDoc(collection(db, COL), {
    ...parsedData,
    orgId,
    createdAt: serverTimestamp(),
  });
  localCache.invalidatePrefix(`${COL}_${orgId}`);
  return ref.id;
}

export async function updateProgram(id: string, data: Partial<ProgramFormData>): Promise<void> {
  const parsedData = ProgramFormDataSchema.partial().parse(data);
  await updateDoc(doc(db, COL, id), parsedData);
  // id 단위 호출이라 orgId 를 모르므로 프로그램 캐시 전체를 무효화한다.
  localCache.invalidatePrefix(`${COL}_`);
}

export async function deleteProgram(id: string): Promise<void> {
  await deleteDoc(doc(db, COL, id));
  localCache.invalidatePrefix(`${COL}_`);
}

/**
 * 프로그램(소분류명)이 활동계획/활동기록에서 사용 중인지 개수를 센다.
 * - activityPlans: `program` 필드가 프로그램명(소분류)을 담는다.
 * - activityRecords: `programCategory` 필드가 프로그램명을 담는다.
 * 등가 필터만 사용하므로 기본 단일필드 인덱스로 충족(복합 인덱스 불필요).
 * getCountFromServer 실패 시 limit(1) 존재 확인으로 폴백한다.
 */
export async function countProgramUsage(
  orgId: string,
  programName: string
): Promise<{ plans: number; records: number }> {
  const plansQ = query(
    collection(db, 'activityPlans'),
    where('orgId', '==', orgId),
    where('program', '==', programName)
  );
  const recordsQ = query(
    collection(db, 'activityRecords'),
    where('orgId', '==', orgId),
    where('programCategory', '==', programName)
  );

  try {
    const [plansSnap, recordsSnap] = await Promise.all([
      getCountFromServer(plansQ),
      getCountFromServer(recordsQ),
    ]);
    return { plans: plansSnap.data().count, records: recordsSnap.data().count };
  } catch (err) {
    // 카운트 집계 미지원/실패 시 존재 여부만 확인 (0 또는 1로 표기)
    logger.warn('countProgramUsage: getCountFromServer 실패, 존재 확인으로 폴백', err);
    const [plansSnap, recordsSnap] = await Promise.all([
      getDocs(query(plansQ, limit(1))),
      getDocs(query(recordsQ, limit(1))),
    ]);
    return { plans: plansSnap.size, records: recordsSnap.size };
  }
}

/**
 * 엑셀에서 파싱된 프로그램 행을 일괄 추가.
 * 기존 데이터와 (대분류+중분류+소분류) 조합이 동일한 행은 스킵.
 * @returns { addedCount, skippedCount }
 */
export async function bulkAddPrograms(
  orgId: string,
  rows: ProgramFormData[]
): Promise<{ addedCount: number; skippedCount: number }> {
  // 프로그램 식별자는 (대분류+중분류+소분류) 조합. 소분류명만으로 비교하면
  // 대/중분류가 다른 동일 소분류가 잘못 스킵되어 데이터가 유실된다.
  const keyOf = (p: { mainCategory: string; midCategory: string; subCategory: string }) =>
    `${p.mainCategory}|${p.midCategory}|${p.subCategory}`;

  const existing = await getPrograms(orgId);
  const seenKeys = new Set(existing.map(keyOf));

  // 기존 데이터뿐 아니라 업로드 행 내부 중복도 함께 스킵
  const toAdd = rows.filter(r => {
    const k = keyOf(r);
    if (seenKeys.has(k)) return false;
    seenKeys.add(k);
    return true;
  });

  if (toAdd.length === 0) {
    return { addedCount: 0, skippedCount: rows.length };
  }

  // Firestore writeBatch 보수적 제한 처리
  const BATCH_SIZE = 250;
  const totalChunks = Math.ceil(toAdd.length / BATCH_SIZE);
  for (let i = 0; i < toAdd.length; i += BATCH_SIZE) {
    const batch = writeBatch(db);
    const chunk = toAdd.slice(i, i + BATCH_SIZE);
    chunk.forEach(r => {
      const parsedData = ProgramFormDataSchema.parse(r);
      const ref = doc(collection(db, COL));
      batch.set(ref, { ...parsedData, orgId, createdAt: serverTimestamp() });
    });
    logger.info(`[Batch] Committing programs upload chunk ${Math.floor(i / BATCH_SIZE) + 1}/${totalChunks}...`);
    await batch.commit();
  }

  localCache.invalidatePrefix(`${COL}_${orgId}`);
  return { addedCount: toAdd.length, skippedCount: rows.length - toAdd.length };
}

