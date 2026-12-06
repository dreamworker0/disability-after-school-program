/**
 * Firestore — 하루 계획틀 (dailyPlanTemplates) 서브컬렉션 관련 함수
 * 경로: organizations/{orgId}/dailyPlanTemplates/{templateId}
 */
import {
  collection, doc, getDocs, addDoc, updateDoc, deleteDoc, deleteField,
  serverTimestamp,
} from 'firebase/firestore';
import { z } from 'zod';
import { db } from '../firebase';
import type { DailyPlanTemplate, DailyPlanTemplateFormData, SlotsByWeekday } from '../../types/dailyPlanTemplate';
import { WEEKDAY_ORDER, DailyPlanTemplateSlotSchema } from '../../types/dailyPlanTemplate';
import { dateStringOrTimestamp } from '../../schemas/common';
import { localCache } from '../localCache';
import { clearDailyPlanTemplateRefs } from './beneficiaryMonthlyActivities';

function subCol(orgId: string) {
  return collection(db, 'organizations', orgId, 'dailyPlanTemplates');
}

// fromDoc 안전 파싱용 스키마 조각 — as 캐스팅 대신 Zod 로 검증/변환한다.
const slotsArraySchema = z.array(DailyPlanTemplateSlotSchema).catch([]);
const labelSchema = z.string().catch('기본형');
const dateSchema = dateStringOrTimestamp.catch('');

/** 빈 배열 키는 제거. undefined도 저장하지 않도록 정리한다. */
function pruneSlotsByWeekday(map: SlotsByWeekday | undefined): SlotsByWeekday | undefined {
  if (!map) return undefined;
  const cleaned: SlotsByWeekday = {};
  let hasAny = false;
  for (const w of WEEKDAY_ORDER) {
    const arr = map[w];
    if (Array.isArray(arr) && arr.length > 0) {
      cleaned[w] = arr;
      hasAny = true;
    }
  }
  return hasAny ? cleaned : undefined;
}

function fromDoc(id: string, orgId: string, data: Record<string, unknown>): DailyPlanTemplate {
  // slotsByWeekday: 요일별 배열을 각각 Zod 로 검증한 뒤 prune
  let byWeekday: SlotsByWeekday | undefined;
  const raw = data.slotsByWeekday;
  if (raw && typeof raw === 'object') {
    const acc: SlotsByWeekday = {};
    const rawMap = raw as Record<number, unknown>;
    for (const w of WEEKDAY_ORDER) {
      if (rawMap[w] !== undefined) acc[w] = slotsArraySchema.parse(rawMap[w]);
    }
    byWeekday = acc;
  }

  return {
    id,
    orgId,
    label: labelSchema.parse(data.label),
    slots: slotsArraySchema.parse(data.slots),
    slotsByWeekday: pruneSlotsByWeekday(byWeekday),
    createdAt: dateSchema.parse(data.createdAt),
    updatedAt: dateSchema.parse(data.updatedAt),
  };
}

/** 기관의 모든 하루 계획틀 조회 (생성순 정렬) */
export async function getDailyPlanTemplates(orgId: string): Promise<DailyPlanTemplate[]> {
  const cacheKey = `dailyPlanTemplates_${orgId}`;
  return localCache.getOrFetch(cacheKey, async () => {
    // ⚠️ orderBy('createdAt') 을 쓰지 않는다. Firestore 는 정렬 필드가 **없는 문서를 결과에서
    // 통째로 제외**하므로, createdAt 이 빠진 계획틀(마이그레이션·수동 생성 유입 등)이 목록에서
    // 조용히 사라진다. 그 상태에서는 beneficiaryMonthlyActivities.dailyPlanTemplateId 가
    // 화면에 없는 계획틀을 계속 가리켜, 이름도 안 뜨고 삭제도 못 하는 참조가 남는다.
    // (스키마의 createdAt .catch('') 폴백은 문서가 반환된 *이후*에만 동작해 이 경우를 못 막는다)
    // 같은 트랩·같은 처방이 beneficiaries.ts 에도 있다. 정렬은 클라이언트에서 한다.
    const snap = await getDocs(subCol(orgId));
    return snap.docs
      .map(d => fromDoc(d.id, orgId, d.data()))
      .sort(compareByCreatedAt);
  }, 60000);
}

/** 생성순(오름차순). createdAt 이 없는 문서는 뒤로 보내되 목록에서 빼지는 않는다. */
function compareByCreatedAt(a: DailyPlanTemplate, b: DailyPlanTemplate): number {
  if (a.createdAt && b.createdAt) return a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id);
  if (a.createdAt) return -1;
  if (b.createdAt) return 1;
  return a.id.localeCompare(b.id);
}

/** 하루 계획틀 추가 */
export async function addDailyPlanTemplate(
  orgId: string,
  data: DailyPlanTemplateFormData,
): Promise<string> {
  const cleaned = pruneSlotsByWeekday(data.slotsByWeekday);
  const payload: Record<string, unknown> = {
    label: data.label,
    slots: data.slots,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (cleaned) payload.slotsByWeekday = cleaned;
  const ref = await addDoc(subCol(orgId), payload);
  localCache.invalidatePrefix(`dailyPlanTemplates_${orgId}`);
  return ref.id;
}

/** 하루 계획틀 수정 */
export async function updateDailyPlanTemplate(
  orgId: string,
  templateId: string,
  data: Partial<DailyPlanTemplateFormData>,
): Promise<void> {
  const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (data.label !== undefined) payload.label = data.label;
  if (data.slots !== undefined) payload.slots = data.slots;
  // slotsByWeekday가 명시적으로 전달된 경우에만 처리.
  // undefined로 들어오면 무시(부분 업데이트), null이거나 빈 객체로 들어오면 필드 삭제.
  if ('slotsByWeekday' in data) {
    const cleaned = pruneSlotsByWeekday(data.slotsByWeekday ?? undefined);
    payload.slotsByWeekday = cleaned ?? deleteField();
  }
  await updateDoc(doc(subCol(orgId), templateId), payload);
  localCache.invalidatePrefix(`dailyPlanTemplates_${orgId}`);
}

/**
 * 하루 계획틀 삭제.
 *
 * 계획틀을 가리키는 `beneficiaryMonthlyActivities.dailyPlanTemplateId` 참조를
 * **전 기간에 걸쳐 먼저 해제한 뒤** 계획틀 문서를 지운다. 순서가 중요하다 —
 * 참조 해제가 실패하면 예외가 그대로 올라가 계획틀은 남으므로 다시 시도할 수 있다.
 * 반대 순서였다면 중간 실패 시 어느 계획틀을 가리키던 참조인지 알 수 없는 고아가 된다.
 *
 * 검사·해제를 호출부(UI)가 아니라 이 함수 안에 두는 이유: 화면마다 흩어 두면
 * 다른 삭제 경로(일괄 처리·스크립트)가 반드시 우회한다.
 *
 * @returns 참조를 해제한 월별 활동 문서 수
 */
export async function deleteDailyPlanTemplate(
  orgId: string,
  templateId: string,
): Promise<{ clearedRefs: number }> {
  const clearedRefs = await clearDailyPlanTemplateRefs(orgId, templateId);
  await deleteDoc(doc(subCol(orgId), templateId));
  localCache.invalidatePrefix(`dailyPlanTemplates_${orgId}`);
  return { clearedRefs };
}
