/**
 * Firestore — 공통 프로그램 변경 감사 로그 (programChangeLogs) 서브컬렉션 관련 함수
 * 경로: organizations/{orgId}/programChangeLogs/{logId}
 *
 * 반 단위 공통 프로그램 일괄변경 시 누가/언제/어느 반·날짜·시간대를
 * 어떤 프로그램으로/왜 바꿨는지 1건씩 추적용 로그를 남긴다 (쓰기 후 불변).
 */
import { collection, addDoc, getDocs, query, where, serverTimestamp } from 'firebase/firestore';
import { db } from '../firebase';
import { ProgramChangeLogSchema, type ProgramChangeLog } from '../../schemas/programChangeLog';
import { fromFirestore } from '../../schemas/common';

export interface ProgramChangeLogInput {
  date: string;
  yearMonth: string;
  group: string;
  timeSlots: string[];
  newProgram: string;
  /** 시간도 함께 변경한 경우 'HH:mm', 아니면 null (Firestore undefined 거부 방지를 위해 null 사용) */
  startTime?: string | null;
  endTime?: string | null;
  reason: string;
  affectedCount: number;
  changedByUid: string;
  changedByName: string;
}

/** 공통 프로그램 변경 감사 로그 1건 기록 (timestamp 는 서버 시각으로 자동 기록) */
export async function addProgramChangeLog(
  orgId: string,
  log: ProgramChangeLogInput,
): Promise<void> {
  await addDoc(collection(db, 'organizations', orgId, 'programChangeLogs'), {
    ...log,
    timestamp: serverTimestamp(),
  });
}

/** 특정 월의 공통 프로그램 변경 이력 조회 (최신순) */
export async function getProgramChangeLogsByMonth(
  orgId: string,
  yearMonth: string,
): Promise<ProgramChangeLog[]> {
  const q = query(
    collection(db, 'organizations', orgId, 'programChangeLogs'),
    where('yearMonth', '==', yearMonth),
  );
  const snap = await getDocs(q);
  // 복합 색인을 피하기 위해 클라이언트에서 최신순 정렬
  return snap.docs
    .map(d => fromFirestore(d, ProgramChangeLogSchema))
    .sort((a, b) => (b.timestamp || '').localeCompare(a.timestamp || ''));
}
