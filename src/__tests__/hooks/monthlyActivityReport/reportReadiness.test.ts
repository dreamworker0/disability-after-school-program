/**
 * computeReportReadiness — 활동 기록지 출력 점검 단위 테스트.
 *
 * 검증 포인트 (기록지가 비거나 누락되는 구조적 원인):
 *  - unassignedWithRecords: 기록은 있는데 반편성이 없음
 *  - unassignedActive: 활성인데 반편성·기록 모두 없음 (비활성은 제외)
 *  - noStaffClients: 반편성됐으나 등록 직원도 미등록 담당자명도 없음
 *  - noPlanWithRecords: 기록은 있는데 개인/반 활동계획이 없음
 */
import { describe, it, expect } from 'vitest';
import { computeReportReadiness, type ReadinessInput } from '../../../hooks/monthlyActivityReport/reportReadiness';
import { BeneficiarySchema, type Beneficiary } from '../../../types/beneficiary';
import { ClassMatchingSchema, type ClassMatching } from '../../../types/classMatching';
import { ActivityRecordSchema, type ActivityRecord } from '../../../types/activityRecord';
import { ActivityPlanSchema, type ActivityPlan } from '../../../types/activityPlan';

const ben = (id: string, isActive = true): Beneficiary =>
  BeneficiarySchema.parse({ id, orgId: 'org1', name: `이용자${id}`, isActive });
const match = (beneficiaryId: string, partial: Partial<ClassMatching> = {}): ClassMatching =>
  ClassMatchingSchema.parse({ beneficiaryId, group: '1반', staffId: 'emp1', yearMonth: '2026-09', ...partial });
const record = (beneficiaryId: string): ActivityRecord =>
  ActivityRecordSchema.parse({ beneficiaryId, orgId: 'org1' });
const plan = (partial: Partial<ActivityPlan>): ActivityPlan =>
  ActivityPlanSchema.parse({ orgId: 'org1', ...partial });

function input(over: Partial<ReadinessInput>): ReadinessInput {
  return {
    beneficiaries: [],
    classMatchings: [],
    records: [],
    employees: [{ id: 'emp1' }],
    plans: [],
    activeClients: [],
    ...over,
  };
}

const ids = (list: Beneficiary[]) => list.map(b => b.id);

describe('computeReportReadiness', () => {
  it('모든 조건이 갖춰지면 문제 목록이 모두 비어 있다', () => {
    const b1 = ben('b1');
    const result = computeReportReadiness(input({
      beneficiaries: [b1],
      classMatchings: [match('b1')],
      records: [record('b1')],
      plans: [plan({ clientId: 'b1' })],
      activeClients: [b1],
    }));
    expect(result).toEqual({
      unassignedWithRecords: [],
      unassignedActive: [],
      noStaffClients: [],
      noPlanWithRecords: [],
    });
  });

  it('기록은 있는데 반편성이 없으면 unassignedWithRecords 로 분류한다', () => {
    const result = computeReportReadiness(input({
      beneficiaries: [ben('b1')],
      records: [record('b1')],
    }));
    expect(ids(result.unassignedWithRecords)).toEqual(['b1']);
    // 같은 이용자가 unassignedActive 에 중복되지 않는다
    expect(result.unassignedActive).toEqual([]);
  });

  it('group 이 빈 반편성은 반편성으로 치지 않는다', () => {
    const result = computeReportReadiness(input({
      beneficiaries: [ben('b1')],
      classMatchings: [match('b1', { group: '' })],
      records: [record('b1')],
    }));
    expect(ids(result.unassignedWithRecords)).toEqual(['b1']);
  });

  it('반편성·기록이 모두 없는 활성 이용자만 unassignedActive 로 분류한다', () => {
    const result = computeReportReadiness(input({
      beneficiaries: [ben('active'), ben('inactive', false)],
    }));
    expect(ids(result.unassignedActive)).toEqual(['active']);
  });

  it('담당 직원이 없거나 등록 직원이 아니면 noStaffClients 로 분류한다', () => {
    const result = computeReportReadiness(input({
      classMatchings: [
        match('noStaff', { staffId: '' }),
        match('unknownStaff', { staffId: 'retired' }),
      ],
      activeClients: [ben('noStaff'), ben('unknownStaff')],
    }));
    expect(ids(result.noStaffClients)).toEqual(['noStaff', 'unknownStaff']);
  });

  it('미등록 담당자명(staffNameOverride)이 있으면 담당자 있음으로 본다 (공백만은 제외)', () => {
    const result = computeReportReadiness(input({
      classMatchings: [
        match('override', { staffId: '', staffNameOverride: '퇴사직원' }),
        match('blank', { staffId: '', staffNameOverride: '   ' }),
      ],
      activeClients: [ben('override'), ben('blank')],
    }));
    expect(ids(result.noStaffClients)).toEqual(['blank']);
  });

  it('staffId 가 비어도 staffIds 첫 번째가 등록 직원이면 담당자 있음으로 본다', () => {
    const result = computeReportReadiness(input({
      classMatchings: [match('b1', { staffId: '', staffIds: ['emp1', 'emp2'] })],
      activeClients: [ben('b1')],
    }));
    expect(result.noStaffClients).toEqual([]);
  });

  it('기록은 있는데 개인·반 활동계획이 모두 없으면 noPlanWithRecords 로 분류한다', () => {
    const result = computeReportReadiness(input({
      classMatchings: [match('b1')],
      records: [record('b1')],
      plans: [plan({ clientId: 'other' }), plan({ group: '2반' })],
      activeClients: [ben('b1')],
    }));
    expect(ids(result.noPlanWithRecords)).toEqual(['b1']);
  });

  it('소속 반의 공통 계획(clientId 없음)이 있으면 계획 있음으로 본다', () => {
    const result = computeReportReadiness(input({
      classMatchings: [match('b1')],
      records: [record('b1')],
      plans: [plan({ group: '1반' })],
      activeClients: [ben('b1')],
    }));
    expect(result.noPlanWithRecords).toEqual([]);
  });

  it('다른 이용자의 개인계획은 같은 반이어도 공통 계획으로 치지 않는다', () => {
    const result = computeReportReadiness(input({
      classMatchings: [match('b1')],
      records: [record('b1')],
      plans: [plan({ group: '1반', clientId: 'b2' })],
      activeClients: [ben('b1')],
    }));
    expect(ids(result.noPlanWithRecords)).toEqual(['b1']);
  });

  it('기록이 없으면 계획이 없어도 noPlanWithRecords 에 넣지 않는다', () => {
    const result = computeReportReadiness(input({
      classMatchings: [match('b1')],
      activeClients: [ben('b1')],
    }));
    expect(result.noPlanWithRecords).toEqual([]);
  });
});
