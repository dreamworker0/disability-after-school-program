import { describe, it, expect } from 'vitest';
import { computeReportReadiness } from '../../hooks/monthlyActivityReport/reportReadiness';
import type { Beneficiary } from '../../types/beneficiary';
import type { ClassMatching } from '../../types/classMatching';
import type { ActivityRecord } from '../../types/activityRecord';
import type { ActivityPlan } from '../../types/activityPlan';

// 테스트는 함수가 읽는 필드만 채운 최소 객체를 사용한다.
const ben = (id: string, name: string, isActive = true) => ({ id, name, isActive } as Beneficiary);
const match = (beneficiaryId: string, group: string, extra: Partial<ClassMatching> = {}) =>
  ({ beneficiaryId, group, staffId: '', ...extra } as ClassMatching);
const rec = (beneficiaryId: string) => ({ beneficiaryId } as ActivityRecord);
const ids = (arr: Beneficiary[]) => arr.map(b => b.id).sort();

describe('computeReportReadiness', () => {
  it('반편성 없음·기록 있음 / 미배정 / 비활성 제외를 구분한다', () => {
    const A = ben('A', '김기록');        // 반편성X, 기록O → unassignedWithRecords
    const B = ben('B', '이미배정');       // 활성, 반편성X, 기록X → unassignedActive
    const C = ben('C', '박탈퇴', false);  // 비활성, 반편성X, 기록X → 어디에도 안 잡힘
    const D = ben('D', '정정상');         // 반편성됨(activeClient)

    const r = computeReportReadiness({
      beneficiaries: [A, B, C, D],
      classMatchings: [match('D', '가', { staffId: 's1' })],
      records: [rec('A'), rec('D')],
      employees: [{ id: 's1' }],
      plans: [{ clientId: 'D' } as ActivityPlan],
      activeClients: [D],
    });

    expect(ids(r.unassignedWithRecords)).toEqual(['A']);
    expect(ids(r.unassignedActive)).toEqual(['B']);
    expect(ids(r.noStaffClients)).toEqual([]);     // D는 등록 직원 s1 배정
    expect(ids(r.noPlanWithRecords)).toEqual([]);  // D는 개인 계획 있음
  });

  it('담당 미지정: 직원 없음/미해결은 잡고, 미등록 담당자명·유효 직원은 제외한다', () => {
    const D1 = ben('D1', '담당없음');
    const D2 = ben('D2', '미등록담당');
    const D3 = ben('D3', '없는직원ID');
    const D4 = ben('D4', '정상담당');
    const activeClients = [D1, D2, D3, D4];

    const r = computeReportReadiness({
      beneficiaries: activeClients,
      classMatchings: [
        match('D1', '가'),                                   // staffId 없음 → 미지정
        match('D2', '가', { staffNameOverride: '홍퇴사' }),   // 미등록 담당자명 → 제외
        match('D3', '나', { staffId: 's9' }),                // 직원 목록에 없음 → 미지정
        match('D4', '나', { staffId: 's1' }),                // 유효 직원 → 제외
      ],
      records: [],
      employees: [{ id: 's1' }],
      plans: [],
      activeClients,
    });

    expect(ids(r.noStaffClients)).toEqual(['D1', 'D3']);
  });

  it('계획 없음·기록 있음: 개인/반 계획이 모두 없을 때만 잡는다', () => {
    const E = ben('E', '계획없음');  // 기록O, 계획X → 잡힘
    const F = ben('F', '반계획');    // 기록O, 반 공통 계획O → 제외
    const G = ben('G', '개인계획');  // 기록O, 개인 계획O → 제외
    const H = ben('H', '기록없음');  // 기록X → 제외
    const activeClients = [E, F, G, H];

    const r = computeReportReadiness({
      beneficiaries: activeClients,
      classMatchings: [
        match('E', '마', { staffId: 's1' }),  // 마반: 계획 없음
        match('F', '나', { staffId: 's1' }),  // 나반: 반 공통 계획 있음
        match('G', '다', { staffId: 's1' }),
        match('H', '라', { staffId: 's1' }),
      ],
      records: [rec('E'), rec('F'), rec('G')],
      employees: [{ id: 's1' }],
      plans: [
        { group: '나' } as ActivityPlan,        // 반 공통 (clientId 없음) → F 충족
        { clientId: 'G' } as ActivityPlan,      // 개인 → G 충족
      ],
      activeClients,
    });

    expect(ids(r.noPlanWithRecords)).toEqual(['E']);
  });
});
