/**
 * Firestore — 직원 상태 변경 감사 로그 (employeeStatusLogs) 서브컬렉션 관련 함수
 * 경로: organizations/{orgId}/employeeStatusLogs/{logId}
 *
 * 직원 활성/휴직/퇴사/비활성 등 상태 전환 시 추적용 로그를 남긴다 (쓰기 전용).
 */
import { collection, addDoc, serverTimestamp } from 'firebase/firestore';
import { db } from '../firebase';

export interface EmployeeStatusLogInput {
  employeeId: string;
  employeeName: string;
  employeeEmail: string;
  previousStatus: string;
  newStatus: string;
  changedByUid: string;
  changedByName: string;
  changedByEmail: string;
  reason: string;
}

/** 직원 상태 변경 감사 로그 1건 기록 (timestamp 는 서버 시각으로 자동 기록) */
export async function addEmployeeStatusLog(
  orgId: string,
  log: EmployeeStatusLogInput,
): Promise<void> {
  await addDoc(collection(db, 'organizations', orgId, 'employeeStatusLogs'), {
    ...log,
    timestamp: serverTimestamp(),
  });
}
