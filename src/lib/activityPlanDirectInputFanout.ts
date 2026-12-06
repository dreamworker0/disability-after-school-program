import type { ActivityPlanFormData, TimeSlot } from '../types/activityPlan';
import type { ClassMatching } from '../types/classMatching';
import type { BeneficiaryMonthlyActivity } from '../types/beneficiaryMonthlyActivity';

/** fan-out 변환에 필요한 입력 행의 최소 형태 (저장 직전 유효성 통과 행) */
export interface FanoutInputRow {
  date: string;
  group: string;
  timeSlot: TimeSlot;
  /** 프로그램명 (호출부에서 trim() 적용한 값을 그대로 사용) */
  program: string;
  /** 계획틀 ID (지정 시 이용자 단위 fan-out, 미지정이면 반 공통 저장) */
  templateId?: string;
}

/**
 * 활동계획 일괄 직접 입력 행들을 업로드용 ActivityPlanFormData 배열로 변환한다.
 *
 * 규칙(ActivityPlanDirectInputModal.handleSave 의 인라인 로직과 동일):
 * - 계획틀(templateId)이 지정된 행은 같은 반·같은 계획틀에 배정된 이용자 각각에게
 *   fan-out 저장한다(이용자 단위 형식, beneficiaryId 포함).
 * - 계획틀 미지정 행, 또는 해당 계획틀 멤버가 없는 행은 반(group) 공통으로 저장한다.
 *
 * 멤버 판정: classMatchings 에서 같은 group 이면서,
 * beneficiaryActivities 에 기록된 해당 이용자의 dailyPlanTemplateId 가 행의 templateId 와 일치하는 경우.
 *
 * 부수효과 없는 순수 함수이며 program 의 추가 trim/검증은 호출부 책임이다.
 */
export function buildFanoutPlans(
  rows: FanoutInputRow[],
  classMatchings: ClassMatching[],
  beneficiaryActivities: BeneficiaryMonthlyActivity[],
): ActivityPlanFormData[] {
  const plansToUpload: ActivityPlanFormData[] = [];
  rows.forEach(r => {
    const base = {
      date: r.date,
      group: r.group,
      timeSlot: r.timeSlot,
      program: r.program,
    };
    // 1단계: 계획틀이 지정된 경우, 해당 반이면서 해당 계획틀을 쓰는 이용자 필터링
    let members = r.templateId
      ? classMatchings.filter(m =>
          m.group === r.group &&
          beneficiaryActivities.find(a => a.beneficiaryId === m.beneficiaryId)?.dailyPlanTemplateId === r.templateId
        )
      : [];

    // 2단계: 계획틀이 없거나, 계획틀을 지정했으나 매칭되는 멤버가 없는 경우 -> 해당 반의 모든 이용자로 fan-out 대상 지정
    if (members.length === 0) {
      members = classMatchings.filter(m => m.group === r.group);
    }

    // 3단계: 도출된 대상자 각각에 대해 일정을 추가
    members.forEach(m => {
      plansToUpload.push({ ...base, beneficiaryId: m.beneficiaryId });
    });
  });
  return plansToUpload;
}
