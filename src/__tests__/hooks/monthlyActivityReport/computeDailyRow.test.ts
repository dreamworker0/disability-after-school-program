/**
 * computeDailyRow 단위 테스트 — 월간 활동기록지 "일별 행" 계산 코어.
 *
 * monthlyReportRegression.test.ts 가 이미 다루는 케이스(스냅샷, 추가 기록 가산,
 * 숨김 자동문구, 결석 (결) 표기)는 중복하지 않고, 빠져 있던 경로를 채운다:
 *  - 공휴일 처리(기록 유무에 따른 분기)
 *  - 계획만 있는 날의 기록 미러링(계획대로 진행 시 일지 미작성 원칙)
 *  - 카테고리(내부/외부/협력/송영) 분배와 누계
 *  - 기록 시간 누락 시 계획 시간 상속 / 자체 시간 우선(조퇴·부분이용)
 *  - 숨김 슬롯의 계획-기록 비대칭 처리
 *  - 이용자별 커스텀 계획틀 + 요일별 override (getSlotsForDate)
 *  - 서비스제공자 우선순위(기록 대체인력 > 일일 대체 > 반편성 담당)
 *  - 특이사항 [specialNote] 접두, hasIssue 플래그, 그룹계획 우선
 */
import { describe, it, expect } from 'vitest';
import { computeDailyRow } from '../../../hooks/monthlyActivityReport/computeDailyRow';
import { DEFAULT_TEMPLATE } from '../../../hooks/monthlyActivityReport/utils';

const D = '2026-06-01'; // 월요일
const day = new Date(`${D}T00:00:00`);

const getSlotCategory = (p: string) =>
  p.includes('송영') ? '송영' : p.includes('외부') ? '외부' : p.includes('협력') ? '협력' : '내부';

function makeCtx(over: Record<string, unknown> = {}): any {
  return {
    day,
    selectedClient: 'b1',
    plansByDate: new Map<string, any[]>(),
    recordsByDate: new Map<string, any[]>(),
    holidays: {},
    activeTemplate: DEFAULT_TEMPLATE,
    matching: { group: 'A반', beneficiaryId: 'b1' },
    providerName: '김선생',
    getSlotCategory,
    dailyPlanTemplatesData: [],
    monthlyActivities: [],
    discrepancies: {},
    ...over,
  };
}

const groupPlan = (timeSlot: string, program: string, startTime: string, endTime: string) =>
  ({ id: `p-${timeSlot}`, date: D, timeSlot, group: 'A반', program, startTime, endTime });

const record = (timeSlot: string, programCategory: string, over: Record<string, unknown> = {}) =>
  ({ id: `r-${timeSlot}`, beneficiaryId: 'b1', date: D, timeSlot, programCategory, status: 'completed', startTime: null, endTime: null, ...over });

describe('computeDailyRow — 공휴일 처리', () => {
  it('공휴일 + 실기록 없음 → (결)공휴일명 표기, 계획·기록·시간 모두 0', () => {
    const { row, accumulators } = computeDailyRow(makeCtx({
      holidays: { [D]: '현충일' },
      plansByDate: new Map([[D, [groupPlan('오전', '미술', '09:30', '12:00')]]]),
    }));
    expect(row.noteText).toBe('(결)현충일');
    expect(row.planText).toBe('');
    expect(row.recordText).toBe('');
    expect(row.dailyInternal).toBe(0);
    expect(accumulators).toEqual({ tPlanned: 0, tInternal: 0, tExternal: 0, tCoop: 0, tTrans: 0 });
  });

  it('공휴일이어도 완료 기록이 있으면 정상 행으로 계산한다', () => {
    const { row, accumulators } = computeDailyRow(makeCtx({
      holidays: { [D]: '임시공휴일' },
      plansByDate: new Map([[D, [groupPlan('오전', '미술', '09:30', '12:00')]]]),
      recordsByDate: new Map([[D, [record('오전', '미술', { startTime: '09:30', endTime: '12:00' })]]]),
    }));
    expect(row.noteText).not.toContain('(결)');
    expect(row.recordText).toBe('09:30~12:00 미술');
    expect(row.dailyInternal).toBe(2.5);
    expect(accumulators.tPlanned).toBe(2.5);
  });
});

describe('computeDailyRow — 계획만 있는 날 (일지 미작성 원칙)', () => {
  it('기록·메모가 전혀 없으면 기록 칸이 계획을 미러링하고 시간도 계획대로 집계된다', () => {
    const { row, accumulators } = computeDailyRow(makeCtx({
      plansByDate: new Map([[D, [
        groupPlan('오전', '미술', '09:30', '12:00'),
        { id: 'pp', date: D, timeSlot: '오후1', clientId: 'b1', planTitle: '체육', startTime: '13:00', endTime: '15:00' },
      ]]]),
    }));
    expect(row.recordText).toBe(row.planText);
    expect(row.planText.split('\n')).toEqual(['09:30~12:00 미술', '13:00~15:00 체육']);
    expect(row.dailyInternal).toBe(4.5);
    expect(accumulators.tPlanned).toBe(4.5);
    expect(accumulators.tInternal).toBe(4.5);
    expect(row.flatRecordSlots).toEqual(row.flatPlanSlots);
  });
});

describe('computeDailyRow — 카테고리 분배(내부/외부/협력/송영)', () => {
  it('프로그램 분류에 따라 일별 시간이 카테고리별로 나뉜다', () => {
    const { row, accumulators } = computeDailyRow(makeCtx({
      plansByDate: new Map([[D, [
        groupPlan('오전송영', '오전송영서비스', '09:00', '09:30'), // 송영 0.5h
        groupPlan('오전', '외부활동', '09:30', '12:00'),           // 외부 2.5h
        groupPlan('오후1', '협력활동', '13:00', '15:00'),          // 협력 2h
        groupPlan('오후2', '미술', '15:00', '17:30'),              // 내부 2.5h
      ]]]),
    }));
    expect(row.dailyTrans).toBe(0.5);
    expect(row.dailyExternal).toBe(2.5);
    expect(row.dailyCoop).toBe(2);
    expect(row.dailyInternal).toBe(2.5);
    expect(accumulators.tPlanned).toBe(7.5);
    expect(accumulators.tTrans + accumulators.tExternal + accumulators.tCoop + accumulators.tInternal).toBe(7.5);
  });
});

describe('computeDailyRow — 기록 시간 상속/우선', () => {
  it('기록에 시간이 없으면 계획 시간을 상속한다', () => {
    const { row } = computeDailyRow(makeCtx({
      plansByDate: new Map([[D, [groupPlan('오후1', '체육', '13:00', '15:00')]]]),
      recordsByDate: new Map([[D, [record('오후1', '체육')]]]),
    }));
    expect(row.recordText).toBe('13:00~15:00 체육');
    expect(row.dailyInternal).toBe(2);
  });

  it('기록 자체 시간이 있으면 계획 시간보다 우선한다(조퇴·부분이용)', () => {
    const { row, accumulators } = computeDailyRow(makeCtx({
      plansByDate: new Map([[D, [groupPlan('오후1', '체육', '13:00', '15:00')]]]),
      recordsByDate: new Map([[D, [record('오후1', '체육', { startTime: '13:00', endTime: '14:00' })]]]),
    }));
    expect(row.recordText).toBe('13:00~14:00 체육');
    expect(row.dailyInternal).toBe(1);
    // 계획 시간은 그대로 2h
    expect(accumulators.tPlanned).toBe(2);
  });
});

describe('computeDailyRow — 숨김 슬롯', () => {
  it('숨김 기록 슬롯은 기록 시간 0, 계획 시간은 유지하며 계획 미러링도 하지 않는다', () => {
    const { row, accumulators } = computeDailyRow(makeCtx({
      plansByDate: new Map([[D, [groupPlan('오전', '미술', '09:30', '12:00')]]]),
      recordsByDate: new Map([[D, [record('오전', '', { status: 'hidden' })]]]),
    }));
    expect(row.planText).toBe('09:30~12:00 미술');
    expect(row.recordText).toBe(''); // 미러링 금지(의도적 미이용)
    expect(row.dailyInternal).toBe(0);
    expect(accumulators.tPlanned).toBe(2.5);
  });
});

describe('computeDailyRow — 이용자별 커스텀 계획틀 + 요일별 override', () => {
  const templates = [{
    id: 't1', orgId: 'org1', label: '단시간형',
    slots: [{ id: 's1', name: '오전', startTime: '09:00', endTime: '12:00' }],
    slotsByWeekday: { 1: [{ id: 's2', name: '오전', startTime: '10:00', endTime: '12:00' }] }, // 월요일만 10시 시작
    createdAt: '', updatedAt: '',
  }];
  const personalPlan = { id: 'pp', date: D, timeSlot: '오전', clientId: 'b1', planTitle: '미술' }; // 시간 없음 → 슬롯 시간 폴백

  it('월요일은 요일 override 슬롯 시간(10:00~12:00)이 적용된다', () => {
    const { row, accumulators } = computeDailyRow(makeCtx({
      monthlyActivities: [{ beneficiaryId: 'b1', dailyPlanTemplateId: 't1' }],
      dailyPlanTemplatesData: templates,
      plansByDate: new Map([[D, [personalPlan]]]),
    }));
    expect(row.planText).toBe('10:00~12:00 미술');
    expect(accumulators.tPlanned).toBe(2);
  });

  it('override 가 없는 요일(화)은 기본 슬롯(09:00~12:00)을 사용한다', () => {
    const D2 = '2026-06-02'; // 화요일
    const { row, accumulators } = computeDailyRow(makeCtx({
      day: new Date(`${D2}T00:00:00`),
      monthlyActivities: [{ beneficiaryId: 'b1', dailyPlanTemplateId: 't1' }],
      dailyPlanTemplatesData: templates,
      plansByDate: new Map([[D2, [{ ...personalPlan, date: D2 }]]]),
    }));
    expect(row.planText).toBe('09:00~12:00 미술');
    expect(accumulators.tPlanned).toBe(3);
  });
});

describe('computeDailyRow — 서비스제공자 우선순위', () => {
  it('기록 대체인력 > 일일(기타) 대체 > 반편성 담당 순으로 표기한다', () => {
    const { row } = computeDailyRow(makeCtx({
      plansByDate: new Map([[D, [groupPlan('오전', '미술', '09:30', '12:00')]]]),
      recordsByDate: new Map([[D, [
        record('오전', '미술', { startTime: '09:30', endTime: '12:00', substituteStaffName: '박대체' }),
        { id: 'rn', beneficiaryId: 'b1', date: D, timeSlot: '기타', programCategory: '', status: 'completed', substituteStaffName: '일일대체' },
      ]]]),
    }));
    // 행 단위 제공자: 일일(기타) 대체인력
    expect(row.provider).toBe('일일대체');
    // 슬롯 단위 제공자: 기록 자체 대체인력이 최우선
    expect(row.flatRecordSlots[0].provider).toBe('박대체');
  });

  it('대체인력이 없으면 반편성 담당(providerName)을 쓴다', () => {
    const { row } = computeDailyRow(makeCtx({
      plansByDate: new Map([[D, [groupPlan('오전', '미술', '09:30', '12:00')]]]),
    }));
    expect(row.provider).toBe('김선생');
    expect(row.flatRecordSlots[0].provider).toBe('김선생');
  });
});

describe('computeDailyRow — 특이사항·이슈 플래그·그룹계획 우선', () => {
  it('specialNote 가 있으면 [접두]로 메모 앞에 붙는다', () => {
    const { row } = computeDailyRow(makeCtx({
      recordsByDate: new Map([[D, [
        { id: 'rn', beneficiaryId: 'b1', date: D, timeSlot: '기타', programCategory: '', status: 'completed', activityNote: '몸살 기운', specialNote: '조퇴' },
      ]]]),
    }));
    expect(row.noteText).toBe('[조퇴] 몸살 기운');
  });

  it('불일치 통계의 issueDates 에 포함된 날짜는 hasIssue=true', () => {
    const discrepancies = { b1: { issueDates: [D] } };
    const withIssue = computeDailyRow(makeCtx({ discrepancies }));
    expect(withIssue.row.hasIssue).toBe(true);
    const other = computeDailyRow(makeCtx({ discrepancies: { b1: { issueDates: ['2026-06-02'] } } }));
    expect(other.row.hasIssue).toBe(false);
  });

  it('같은 슬롯에 그룹계획과 개인계획이 모두 있으면 그룹계획이 우선한다', () => {
    const { row } = computeDailyRow(makeCtx({
      plansByDate: new Map([[D, [
        groupPlan('오전', '그룹미술', '10:00', '11:00'),
        { id: 'pp', date: D, timeSlot: '오전', clientId: 'b1', planTitle: '개인미술', startTime: '13:00', endTime: '14:00' },
      ]]]),
    }));
    expect(row.planText).toBe('10:00~11:00 그룹미술');
  });
});

describe('computeDailyRow — 계획틀에 없는 요일(off-template) 계획 표시', () => {
  // 요일별 계획틀에 없는 목요일: 템플릿 슬롯이 비어 있어도, 그 슬롯명으로 저장된 임의 계획이
  // 활동계획 칸과 시간 합계에 표시되어야 한다(기록은 기존 추가-기록 경로로 기록 칸에 표시).
  const THU = '2026-06-11';
  const offTemplate = {
    id: 't-mon', orgId: 'org1', label: '월요일만',
    slots: [],
    slotsByWeekday: { 1: [{ id: 's1', name: '오전', startTime: '09:30', endTime: '12:00' }] },
    createdAt: '', updatedAt: '',
  };

  it('템플릿 밖 슬롯의 계획이 활동계획 칸·시간 합계에, 기록은 기록 칸에 표시된다', () => {
    const { row, accumulators } = computeDailyRow(makeCtx({
      day: new Date(`${THU}T00:00:00`),
      monthlyActivities: [{ beneficiaryId: 'b1', dailyPlanTemplateId: 't-mon' }],
      dailyPlanTemplatesData: [offTemplate],
      plansByDate: new Map([[THU, [{ id: 'pc', date: THU, timeSlot: '나들이', group: 'A반', program: '나들이체험', startTime: '10:00', endTime: '17:00' }]]]),
      recordsByDate: new Map([[THU, [{ id: 'rc', beneficiaryId: 'b1', date: THU, timeSlot: '나들이', programCategory: '나들이체험', status: 'completed', startTime: '10:00', endTime: '17:00' }]]]),
    }));
    expect(row.planText).toBe('10:00~17:00 나들이체험');
    expect(row.recordText).toBe('10:00~17:00 나들이체험');
    expect(row.flatPlanSlots).toHaveLength(1);
    expect(accumulators.tPlanned).toBe(7);
    expect(row.dailyInternal).toBe(7); // getSlotCategory → 내부
  });
});
