import {
  collection,
  doc,
  getDocs,
  setDoc,
  query,
  where,
  serverTimestamp,
  deleteField,
} from 'firebase/firestore';
import { db } from '../firebase';
import type {
  BeneficiaryMonthlyActivity,
  BeneficiaryMonthlyActivityFormData,
} from '../../types/beneficiaryMonthlyActivity';
import { BeneficiaryMonthlyActivitySchema } from '../../types/beneficiaryMonthlyActivity';
import { logger } from '../logger';
import { createDocParser } from './parseDoc';
import { invalidateMonthlyOrgDataSnapshot } from './monthlyOrgDataSnapshot';

const COL = 'beneficiaryMonthlyActivities';

// Timestamp→ISO 변환 및 필드별 폴백은 BeneficiaryMonthlyActivitySchema 가 담당한다.
const fromDoc = createDocParser(BeneficiaryMonthlyActivitySchema, 'BeneficiaryMonthlyActivity');

/**
 * 특정 당사자의 특정 월 활동 데이터를 조회합니다.
 * 없으면 null을 반환합니다.
 */
export async function getBeneficiaryMonthlyActivity(
  orgId: string,
  beneficiaryId: string,
  yearMonth: string
): Promise<BeneficiaryMonthlyActivity | null> {
  try {
    const q = query(
      collection(db, COL),
      where('orgId', '==', orgId),
      where('beneficiaryId', '==', beneficiaryId),
      where('yearMonth', '==', yearMonth)
    );
    const snap = await getDocs(q);
    if (snap.empty) return null;
    const d = snap.docs[0];
    return fromDoc(d.id, d.data() as Record<string, unknown>);
  } catch (err) {
    logger.error('[beneficiaryMonthlyActivities] getBeneficiaryMonthlyActivity error', err);
    return null;
  }
}

/**
 * 특정 월의 모든 활동 데이터를 조회합니다.
 */
export async function getBeneficiaryMonthlyActivitiesByMonth(
  orgId: string,
  yearMonth: string
): Promise<BeneficiaryMonthlyActivity[]> {
  try {
    const q = query(
      collection(db, COL),
      where('orgId', '==', orgId),
      where('yearMonth', '==', yearMonth)
    );
    const snap = await getDocs(q);
    return snap.docs.map(d => fromDoc(d.id, d.data() as Record<string, unknown>));
  } catch (err) {
    logger.error('[beneficiaryMonthlyActivities] getBeneficiaryMonthlyActivitiesByMonth error', err);
    return [];
  }
}

/**
 * 특정 당사자의 모든 월별 활동 데이터를 조회합니다 (월 무관, 전체 이력).
 * 시비 적용 타임라인 등 당사자 단위 조회에 사용합니다.
 */
export async function getBeneficiaryMonthlyActivitiesByBeneficiary(
  orgId: string,
  beneficiaryId: string
): Promise<BeneficiaryMonthlyActivity[]> {
  try {
    const q = query(
      collection(db, COL),
      where('orgId', '==', orgId),
      where('beneficiaryId', '==', beneficiaryId)
    );
    const snap = await getDocs(q);
    return snap.docs.map(d => fromDoc(d.id, d.data() as Record<string, unknown>));
  } catch (err) {
    logger.error('[beneficiaryMonthlyActivities] getBeneficiaryMonthlyActivitiesByBeneficiary error', err);
    return [];
  }
}

/**
 * 특정 하루 계획틀을 참조하는 모든 월별 활동 문서를 조회합니다 (월 무관, 전 기간).
 *
 * ⚠️ 이 함수는 다른 조회 함수와 달리 오류를 삼키지 않고 그대로 던집니다.
 * 계획틀 삭제 전 참조 검사에 쓰이므로, 조회 실패를 "참조 없음(0건)"으로
 * 오해하면 참조를 남긴 채 부모를 지우게 된다 — 삭제는 fail-closed 여야 한다.
 */
export async function getMonthlyActivitiesByTemplate(
  orgId: string,
  templateId: string
): Promise<BeneficiaryMonthlyActivity[]> {
  const q = query(
    collection(db, COL),
    where('orgId', '==', orgId),
    where('dailyPlanTemplateId', '==', templateId)
  );
  const snap = await getDocs(q);
  return snap.docs.map(d => fromDoc(d.id, d.data() as Record<string, unknown>));
}

/**
 * 특정 하루 계획틀을 가리키는 참조를 전 기간에 걸쳐 해제합니다.
 * 월별 활동 문서 자체는 독립적 가치(특이사항·시비 적용 여부 등)를 가지므로 남기고,
 * `dailyPlanTemplateId` 필드만 제거한다.
 *
 * @returns 참조를 해제한 문서 수
 */
export async function clearDailyPlanTemplateRefs(
  orgId: string,
  templateId: string
): Promise<number> {
  const docs = await getMonthlyActivitiesByTemplate(orgId, templateId);
  if (docs.length === 0) return 0;

  const { writeBatch } = await import('firebase/firestore');
  for (let i = 0; i < docs.length; i += 450) {
    const batch = writeBatch(db);
    for (const d of docs.slice(i, i + 450)) {
      batch.update(doc(db, COL, d.id), {
        dailyPlanTemplateId: deleteField(),
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  }
  return docs.length;
}

/**
 * 당사자의 월별 활동 데이터를 생성하거나 덮어씁니다 (upsert).
 * 문서 ID는 `{orgId}_{beneficiaryId}_{yearMonth}` 형식으로 결정론적으로 생성합니다.
 */
export async function upsertBeneficiaryMonthlyActivity(
  orgId: string,
  beneficiaryId: string,
  yearMonth: string,
  data: BeneficiaryMonthlyActivityFormData
): Promise<void> {
  const docId = `${orgId}_${beneficiaryId}_${yearMonth}`;
  const ref = doc(db, COL, docId);

  // undefined 필드 제거 후 저장
  const cleanData: Record<string, unknown> = {
    orgId,
    beneficiaryId,
    yearMonth,
    updatedAt: serverTimestamp(),
  };

  if (data.dailyPlanTemplateId !== undefined && data.dailyPlanTemplateId !== '') {
    cleanData.dailyPlanTemplateId = data.dailyPlanTemplateId;
  }
  if (data.note !== undefined) {
    cleanData.note = data.note;
  }
  if (data.reducedHoursReason !== undefined) {
    cleanData.reducedHoursReason = data.reducedHoursReason;
  }
  // boolean은 false도 저장 (명시적으로 항상 저장)
  cleanData.cityHoursEnabled = data.cityHoursEnabled ?? false;

  await setDoc(ref, cleanData, { merge: true });

  // 월별 조직 데이터의 SWR 스냅샷에는 방금 덮어쓴 이전 값이 남아 있다. 비우지 않으면
  // 활동계획·활동기록 화면 재진입 시 최대 30분간 옛 계획틀 지정이 먼저 그려진다.
  // 무효화를 화면이 아니라 저장 계층에 두는 이유: 화면마다 흩어 두면 다른 저장 경로가
  // 반드시 우회한다(`deleteDailyPlanTemplate` 주석과 같은 논리).
  invalidateMonthlyOrgDataSnapshot(orgId, yearMonth);
}
