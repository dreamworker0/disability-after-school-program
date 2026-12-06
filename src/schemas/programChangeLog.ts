import { z } from 'zod';
import { dateStringOrTimestamp } from './common';

/**
 * 공통 프로그램 변경(반 단위 일괄변경) 감사 로그.
 * 경로: organizations/{orgId}/programChangeLogs/{logId} (서브컬렉션, 쓰기 후 불변)
 * orgId는 경로로 결정되므로 문서 본문에는 담지 않는다.
 * 모든 필드에 .catch 폴백을 두어 읽기 시 렌더 크래시를 방지한다.
 */
export const ProgramChangeLogSchema = z.object({
  id: z.string().catch(''),
  date: z.string().catch(''),          // 적용 날짜 'YYYY-MM-DD'
  yearMonth: z.string().catch(''),     // 월별 조회용 'YYYY-MM'
  group: z.string().catch(''),         // 반(월별 그룹)
  timeSlots: z.array(z.string()).catch([]),
  newProgram: z.string().catch(''),    // 변경된 프로그램명
  startTime: z.string().nullish().catch(null), // 시간도 함께 변경한 경우 'HH:mm', 아니면 null
  endTime: z.string().nullish().catch(null),
  reason: z.string().catch(''),        // 변경 사유
  affectedCount: z.number().catch(0),  // 변경된 기록 건수
  changedByUid: z.string().catch(''),
  changedByName: z.string().catch(''),
  timestamp: dateStringOrTimestamp.catch(''),
});

export type ProgramChangeLog = z.infer<typeof ProgramChangeLogSchema>;
