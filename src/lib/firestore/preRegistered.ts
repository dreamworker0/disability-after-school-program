/**
 * Firestore — 사전 등록 직원 (preRegistered) 서브컬렉션 관련 함수
 * 경로: organizations/{orgId}/preRegistered/{preRegId}
 *
 * 초대 코드로 가입하기 전, 관리자가 미리 등록해 둔 직원 명단.
 */
import { collection, doc, getDocs, addDoc, deleteDoc, serverTimestamp } from 'firebase/firestore';
import { z } from 'zod';
import { db } from '../firebase';
import { dateStringOrTimestamp } from '../../schemas/common';
import { createDocParser } from './parseDoc';

const SUB_COL = 'preRegistered';

/** 읽기(fromDoc) 안전 파싱용 — 모든 필드에 .catch 폴백을 두어 렌더 크래시를 방지한다. */
export const PreRegisteredSchema = z.object({
  id: z.string().catch(''),
  name: z.string().catch(''),
  email: z.string().catch(''),
  createdAt: dateStringOrTimestamp.optional().catch(undefined),
});

export type PreRegistered = z.infer<typeof PreRegisteredSchema>;

const fromDoc = createDocParser(PreRegisteredSchema, 'PreRegistered');

/** 기관의 사전 등록 직원 전체 조회 (이름 오름차순) */
export async function getPreRegistered(orgId: string): Promise<PreRegistered[]> {
  const snap = await getDocs(collection(db, 'organizations', orgId, SUB_COL));
  return snap.docs
    .map(d => fromDoc(d.id, d.data()))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** 사전 등록 직원 추가 */
export async function addPreRegistered(
  orgId: string,
  data: { name: string; email: string },
): Promise<string> {
  const ref = await addDoc(collection(db, 'organizations', orgId, SUB_COL), {
    name: data.name.trim(),
    email: data.email.trim().toLowerCase(),
    createdAt: serverTimestamp(),
  });
  return ref.id;
}

/** 사전 등록 직원 삭제 */
export async function deletePreRegistered(orgId: string, preRegId: string): Promise<void> {
  await deleteDoc(doc(db, 'organizations', orgId, SUB_COL, preRegId));
}
