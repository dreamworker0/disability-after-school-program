/**
 * 활동 기록지 출력 점검 로직 (순수 함수).
 * 기록지가 비거나 누락되는 구조적 원인을 탐지한다. UI(MonthlyReportReadinessPanel)와 분리해 단위 테스트가 가능하다.
 */
import type { Beneficiary } from '../../types/beneficiary';
import type { ClassMatching } from '../../types/classMatching';
import type { ActivityRecord } from '../../types/activityRecord';
import type { ActivityPlan } from '../../types/activityPlan';

export interface ReadinessInput {
  /** 해당 월에 유효한(활성 + 그달 이전 등록한 비활성 포함) 이용자 */
  beneficiaries: Beneficiary[];
  classMatchings: ClassMatching[];
  records: ActivityRecord[];
  /** id만 사용 (등록 직원 존재 확인용) */
  employees: { id: string }[];
  plans: ActivityPlan[];
  /** 그달 반편성된(=출력 대상) 이용자 */
  activeClients: Beneficiary[];
}

export interface ReadinessResult {
  /** 기록은 있는데 반편성이 없어 기록지에 안 나오는 이용자 (가장 시급) */
  unassignedWithRecords: Beneficiary[];
  /** 활성인데 그달 반편성이 없는 이용자 */
  unassignedActive: Beneficiary[];
  /** 반편성됐으나 담당 직원도 미등록 담당자명도 없는 이용자 */
  noStaffClients: Beneficiary[];
  /** 기록은 있는데 (개인/반) 활동계획이 전혀 없는 이용자 */
  noPlanWithRecords: Beneficiary[];
}

export function computeReportReadiness({
  beneficiaries,
  classMatchings,
  records,
  employees,
  plans,
  activeClients,
}: ReadinessInput): ReadinessResult {
  const assigned = new Set(classMatchings.filter(m => m.group).map(m => m.beneficiaryId));
  const recordedIds = new Set(records.map(r => r.beneficiaryId));
  const empIds = new Set(employees.map(e => e.id));

  const unassignedWithRecords = beneficiaries.filter(b => !assigned.has(b.id) && recordedIds.has(b.id));
  const unassignedActive = beneficiaries.filter(b => !assigned.has(b.id) && !recordedIds.has(b.id) && b.isActive);

  const noStaffClients = activeClients.filter(c => {
    const m = classMatchings.find(mm => mm.beneficiaryId === c.id && mm.group);
    if (m?.staffNameOverride && m.staffNameOverride.trim()) return false; // 미등록 담당자명으로 채워짐
    const staffId = m?.staffId || m?.staffIds?.[0] || '';
    return !staffId || !empIds.has(staffId);
  });

  const noPlanWithRecords = activeClients.filter(c => {
    if (!recordedIds.has(c.id)) return false;
    const group = classMatchings.find(mm => mm.beneficiaryId === c.id && mm.group)?.group;
    const hasPlan = plans.some(p => p.clientId === c.id || (group && p.group === group && !p.clientId));
    return !hasPlan;
  });

  return { unassignedWithRecords, unassignedActive, noStaffClients, noPlanWithRecords };
}
