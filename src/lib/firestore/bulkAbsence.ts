/**
 * 연속 결석 일괄 등록/삭제를 위한 Firestore 배치 함수.
 *
 * 이용인이 여행, 입원, 가족행사 등으로 여러 날 연속 출석하지 못할 때,
 * 관리자가 한 번의 입력으로 기간 내 운영일에 결석 레코드를 일괄 생성/삭제한다.
 *
 * 2026-11 변경:
 *  - 일괄 등록으로 만든 문서에 `bulkAbsenceBatchId` 표식을 붙이고, 되돌리기는 **표식이 있는 문서만** 지운다.
 *    예전에는 기간 안의 hidden/absent 를 작성자·출처와 무관하게 모두 지워, 직원이 따로 입력한 개별 결석이나
 *    관리자가 숨긴 계획 칸까지 사라졌다.
 *  - 문서 ID 를 '이용인·날짜·칸' 고정값으로 만든다. 같은 기간을 두 사람이 동시에 저장해도
 *    같은 문서를 덮어쓸 뿐 중복이 생기지 않는다(예전에는 조회 후 배치 쓰기라 둘 다 새 문서를 만들었다).
 */
import {
  collection, doc, getDocs, writeBatch,
  query, where, orderBy, serverTimestamp
} from 'firebase/firestore';
import { db } from '../firebase';
import { format } from 'date-fns';
import { listBulkAbsenceTargetDays } from '../bulkAbsenceDates';
import type { ActivityRecordFormData } from '../../types/activityRecord';
import type { ScheduleSetting } from '../../types/scheduleSetting';

const COL = 'activityRecords';

/** 일괄 결석 문서 ID 의 '칸' 자리에 쓰는 결석(absent) 문서 표식 — 계획 칸 이름과 겹치지 않게 한다 */
const ABSENT_SLOT_KEY = '__absent__';

/**
 * 일괄 결석 문서의 고정 ID. 칸 이름에 '/' 등 문서 ID 에 쓸 수 없는 문자가 있어도 안전하게 인코딩한다.
 * 같은 이용인·날짜·칸이면 늘 같은 ID 라, 동시 저장이 중복 대신 덮어쓰기가 된다.
 */
export function bulkAbsenceDocId(beneficiaryId: string, date: string, slot: string | typeof ABSENT_SLOT_KEY): string {
  return `bulkabs_${encodeURIComponent(beneficiaryId)}_${date}_${encodeURIComponent(slot)}`;
}

function newBatchId(): string {
  return typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export interface BulkAbsenceParams {
  beneficiaryId: string;
  beneficiaryName: string;
  startDate: string;       // 'yyyy-MM-dd'
  endDate: string;          // 'yyyy-MM-dd'
  reason: string;           // 결석 사유
  templateSlots: string[];  // 해당 이용인의 템플릿 슬롯 이름 목록
  holidays: Record<string, string>;  // 공휴일 맵 (date -> name)
  /** 주말 제외 여부 판단용 설정 이력. 생략하면 주말을 제외한다(기존 동작). */
  scheduleSettings?: ScheduleSetting[];
}

export interface BulkAbsenceResult {
  createdDates: string[];
  skippedDates: string[];   // 기존 기록이 있어 건너뛴 날짜
  /** 이번 등록으로 만든 문서에 붙인 표식 (되돌리기 판별용) */
  batchId: string;
}

/**
 * 기간 내 운영일에 결석 레코드를 일괄 생성.
 *
 * 각 운영일에 대해:
 *  - 모든 템플릿 슬롯에 status: 'hidden' 레코드 생성
 *  - '기타' 슬롯에 status: 'absent', specialNote: '사유' 레코드 생성
 *
 * 기존에 기록(completed/pending_review/absent)이 있는 날은 건너뛴다.
 */
export async function bulkCreateAbsenceRecords(
  orgId: string,
  userId: string,
  params: BulkAbsenceParams
): Promise<BulkAbsenceResult> {
  const { beneficiaryId, beneficiaryName, startDate, endDate, reason, templateSlots, holidays, scheduleSettings } = params;

  // 1) 기간 내 운영일 산출 (공휴일 + 주말 제외 — 주말은 그 달의 설정 이력을 따름)
  const weekdays = listBulkAbsenceTargetDays(startDate, endDate, holidays, scheduleSettings ?? []);

  const batchId = newBatchId();
  if (weekdays.length === 0) {
    return { createdDates: [], skippedDates: [], batchId };
  }

  // 2) 기존 기록 확인 — 이미 기록이 있는 날짜 건너뛰기
  const dateStrings = weekdays.map(d => format(d, 'yyyy-MM-dd'));
  const existingDates = new Set<string>();

  // Firestore 'in' 쿼리 최대 30개 제한으로 청크 분할
  const QUERY_CHUNK = 30;
  for (let i = 0; i < dateStrings.length; i += QUERY_CHUNK) {
    const chunk = dateStrings.slice(i, i + QUERY_CHUNK);
    const q = query(
      collection(db, COL),
      where('orgId', '==', orgId),
      where('beneficiaryId', '==', beneficiaryId),
      where('date', 'in', chunk)
    );
    const snap = await getDocs(q);
    snap.docs.forEach(d => {
      const data = d.data();
      // completed, pending_review, absent 상태의 기록이 있으면 해당 날짜 건너뛰기
      if (data.status === 'completed' || data.status === 'pending_review' || data.status === 'absent') {
        existingDates.add(data.date as string);
      }
    });
  }

  const targetDates = dateStrings.filter(d => !existingDates.has(d));
  const skippedDates = dateStrings.filter(d => existingDates.has(d));

  if (targetDates.length === 0) {
    return { createdDates: [], skippedDates, batchId };
  }

  // 3) Firestore writeBatch로 일괄 생성 (최대 500 ops per batch)
  const MAX_OPS = 450; // 안전 마진
  let opCount = 0;
  let batch = writeBatch(db);

  for (const dateStr of targetDates) {
    // 각 템플릿 슬롯에 hidden 레코드 생성
    for (const slot of templateSlots) {
      const hiddenData: ActivityRecordFormData = {
        date: dateStr,
        beneficiaryId,
        beneficiaryName,
        timeSlot: slot,
        programCategory: '',
        startTime: '',
        endTime: '',
        status: 'hidden',
        supportContent: '',
        paymentApproved: false,
        paymentModified: false,
      };

      const ref = doc(db, COL, bulkAbsenceDocId(beneficiaryId, dateStr, slot));
      batch.set(ref, {
        ...hiddenData,
        bulkAbsenceBatchId: batchId,
        orgId,
        createdBy: userId,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      opCount++;

      if (opCount >= MAX_OPS) {
        await batch.commit();
        batch = writeBatch(db);
        opCount = 0;
      }
    }

    // '기타' 슬롯에 absent 레코드 생성
    const absentData: ActivityRecordFormData = {
      date: dateStr,
      beneficiaryId,
      beneficiaryName,
      timeSlot: '기타',
      programCategory: '',
      startTime: '',
      endTime: '',
      status: 'absent',
      activityNote: `(결) ${reason}`,   // 특이사항 섹션에 결석 사유 표시
      supportContent: '',
      paymentApproved: false,
      paymentModified: false,
    };

    const absentRef = doc(db, COL, bulkAbsenceDocId(beneficiaryId, dateStr, ABSENT_SLOT_KEY));
    batch.set(absentRef, {
      ...absentData,
      bulkAbsenceBatchId: batchId,
      specialNote: reason,
      orgId,
      createdBy: userId,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    opCount++;

    if (opCount >= MAX_OPS) {
      await batch.commit();
      batch = writeBatch(db);
      opCount = 0;
    }
  }

  // 남은 배치 커밋
  if (opCount > 0) {
    await batch.commit();
  }

  return { createdDates: targetDates, skippedDates, batchId };
}

export interface BulkAbsenceRevertPlan {
  /** 지울 문서 — 일괄 등록 표식(bulkAbsenceBatchId)이 있는 hidden/absent */
  deleteIds: string[];
  /** 기간 안에 있지만 표식이 없어 남기는 hidden/absent 수 (개별 입력 결석·숨긴 계획 칸·이전 방식 일괄 등록) */
  keptUnmarkedCount: number;
}

/**
 * 되돌리기 대상을 조회만 한다 (삭제 전 확인 창에 건수를 보여 주려고 분리했다).
 *
 * 일괄 등록 표식이 있는 hidden/absent 만 지울 대상이다. completed/pending_review 는 표식이 있어도
 * 남긴다 — 직원이 결석을 실제 출석 기록으로 바꿔 쓴 경우다.
 */
export async function planBulkAbsenceRevert(
  orgId: string,
  beneficiaryId: string,
  dates: string[]
): Promise<BulkAbsenceRevertPlan> {
  const deleteIds: string[] = [];
  let keptUnmarkedCount = 0;
  if (dates.length === 0) return { deleteIds, keptUnmarkedCount };

  // Firestore 'in' 쿼리 최대 30개 제한으로 청크 분할
  const QUERY_CHUNK = 30;
  for (let i = 0; i < dates.length; i += QUERY_CHUNK) {
    const chunk = dates.slice(i, i + QUERY_CHUNK);
    const q = query(
      collection(db, COL),
      where('orgId', '==', orgId),
      where('beneficiaryId', '==', beneficiaryId),
      where('date', 'in', chunk),
      orderBy('date')
    );
    const snap = await getDocs(q);
    snap.docs.forEach(d => {
      const data = d.data();
      if (data.status !== 'hidden' && data.status !== 'absent') return;
      if (typeof data.bulkAbsenceBatchId === 'string' && data.bulkAbsenceBatchId) {
        deleteIds.push(d.id);
      } else {
        keptUnmarkedCount++;
      }
    });
  }
  return { deleteIds, keptUnmarkedCount };
}

/** planBulkAbsenceRevert 가 고른 문서를 일괄 삭제한다. 지운 수를 돌려준다. */
export async function deleteBulkAbsenceRecords(ids: string[]): Promise<number> {
  const MAX_OPS = 450;
  for (let i = 0; i < ids.length; i += MAX_OPS) {
    const chunk = ids.slice(i, i + MAX_OPS);
    const batch = writeBatch(db);
    chunk.forEach(id => batch.delete(doc(db, COL, id)));
    await batch.commit();
  }
  return ids.length;
}
