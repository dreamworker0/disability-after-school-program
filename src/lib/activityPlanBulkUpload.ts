import type { ActivityPlanFormData, TimeSlot } from '../types/activityPlan';

/** 엑셀 시트에서 읽어들인 한 행(헤더명 → 셀 값) */
export type ActivityPlanBulkUploadRow = Record<string, string | number>;

/** 행 파싱 결과: 변환된 계획 목록과 차단성 오류 목록 */
export interface ParseActivityPlanBulkUploadResult {
  newPlans: ActivityPlanFormData[];
  errors: string[];
}

/**
 * 활동계획 엑셀 일괄 업로드 행들을 검증·정규화하여 ActivityPlanFormData 목록으로 변환한다.
 *
 * ActivityPlanBulkUploadModal 의 인라인 루프를 분리한 것으로 동작은 동일하다.
 * - 행 번호는 엑셀 기준(헤더가 1행)이므로 인덱스 + 2.
 * - 날짜는 앞 10자리만 사용(`yyyy-MM-dd`), 그 외 필드는 문자열로 변환.
 * - 날짜/배정반/오전·오후/프로그램 중 하나라도 비어 있으면 해당 행은 조용히 무시한다.
 * - 하루계획틀이 '(기본)' 이 아니면서 라벨→id 매핑에 없으면 차단성 오류를 추가하고 그 행은 건너뛴다.
 * - 매핑 검증은 React/Firestore 의존 없이 순수 객체 입출력만 사용한다.
 */
export function parseActivityPlanBulkUploadRows(
  rawData: ActivityPlanBulkUploadRow[],
  templateLabelToIdMap: Record<string, string>,
): ParseActivityPlanBulkUploadResult {
  const newPlans: ActivityPlanFormData[] = [];
  const errors: string[] = [];

  for (let i = 0; i < rawData.length; i++) {
    const row = rawData[i];
    const rowNum = i + 2; // 엑셀 기준 (헤더가 1행)
    const dateStr = row['날짜'] ? String(row['날짜']).substring(0, 10) : undefined;
    const group = row['배정반'] ? String(row['배정반']) : undefined;
    const templateLabel = row['하루계획틀'] ? String(row['하루계획틀']) : undefined;
    const timeSlot = row['오전/오후'] ? String(row['오전/오후']) : undefined;
    const program = row['프로그램'] ? String(row['프로그램']) : undefined;

    if (!dateStr || !group || !timeSlot || !program) continue;

    // 하루 계획틀 이름 검증
    if (templateLabel && templateLabel !== '(기본)') {
      if (!templateLabelToIdMap[templateLabel]) {
        errors.push(`${rowNum}행: 하루계획틀 "${templateLabel}"을 찾을 수 없습니다.`);
        continue;
      }
    }

    newPlans.push({
      date: dateStr,
      group,
      dailyPlanTemplateLabel: templateLabel || null,
      timeSlot: timeSlot as TimeSlot,
      program,
    });
  }

  return { newPlans, errors };
}
