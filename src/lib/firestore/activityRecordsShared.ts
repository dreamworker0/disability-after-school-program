import type { ActivityRecord } from '../../types/activityRecord';
import { ActivityRecordSchema } from '../../types/activityRecord';
import { createDocParser } from './parseDoc';

/** activityRecords 컬렉션명 — 읽기·구독·쓰기 모듈이 공유한다 */
export const COL = 'activityRecords';

// Timestamp→ISO 변환 및 필드별 폴백은 ActivityRecordSchema 가 담당한다.
export const fromDoc = createDocParser(ActivityRecordSchema, 'ActivityRecord');

/** 기존 orderBy(date, beneficiaryName) 표시 순서 — 델타 캐시 경로들이 공유한다 */
export function sortForDisplay(records: ActivityRecord[]): ActivityRecord[] {
  return records.sort((a, b) => {
    if (a.date !== b.date) return a.date < b.date ? -1 : 1;
    return (a.beneficiaryName || '').localeCompare(b.beneficiaryName || '');
  });
}
