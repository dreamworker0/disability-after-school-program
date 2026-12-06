import { describe, it, expect } from 'vitest';
import {
  planCommonProgramInsert,
  resolveMemberSlots,
  type MemberInsertData,
  type TemplateSlot,
} from '../../lib/commonProgramInsert';
import type { ActivityRecord } from '../../types/activityRecord';
import type { ActivityPlan } from '../../types/activityPlan';
import type { BeneficiaryMonthlyActivity } from '../../types/beneficiaryMonthlyActivity';
import type { DailyPlanTemplate } from '../../types/dailyPlanTemplate';

const DATE = '2026-06-15';
const BID = 'b1';

const rec = (o: Partial<ActivityRecord>): ActivityRecord => ({
  id: 'r', orgId: 'o', beneficiaryId: BID, beneficiaryName: '', date: DATE,
  timeSlot: null, startTime: null, endTime: null, programCategory: '', supportContent: '',
  paymentApproved: false, paymentModified: false, createdBy: '', createdAt: '', updatedAt: '',
  ...o,
}) as unknown as ActivityRecord;

const plan = (o: Partial<ActivityPlan>): ActivityPlan => ({ date: DATE, ...o }) as unknown as ActivityPlan;

/** dailyPlanTemplatesData 를 비워두면 resolveMemberSlots 는 fallbackTemplate 을 그대로 쓴다. */
const dataWith = (over: Partial<MemberInsertData>): MemberInsertData => ({
  records: [],
  plans: [],
  monthlyActivities: [],
  dailyPlanTemplatesData: [],
  fallbackTemplate: [],
  ...over,
});

describe('planCommonProgramInsert', () => {
  it('겹치는 블록이 없으면 kind=create, 삽입 1건만 만든다', () => {
    const fallbackTemplate: TemplateSlot[] = [{ name: '오후1', startTime: '13:00', endTime: '15:00' }];
    const result = planCommonProgramInsert(
      { beneficiaryId: BID, group: 'A', date: DATE, winStart: '19:00', winEnd: '20:00', program: '특강' },
      dataWith({ fallbackTemplate }),
    );
    expect(result.kind).toBe('create');
    expect(result.overlapCount).toBe(0);
    expect(result.creates).toEqual([
      { timeSlot: '특강', startTime: '19:00', endTime: '20:00', programCategory: '특강' },
    ]);
    expect(result.updates).toEqual([]);
    expect(result.deletes).toEqual([]);
  });

  it('창에 완전히 포함된 기록은 삭제(delete)된다', () => {
    const fallbackTemplate: TemplateSlot[] = [{ name: '오후1', startTime: '13:00', endTime: '15:00' }];
    const records = [rec({ id: 'r1', timeSlot: '오후1', startTime: '13:00', endTime: '15:00', programCategory: '미술', status: 'completed' })];
    const result = planCommonProgramInsert(
      { beneficiaryId: BID, group: 'A', date: DATE, winStart: '13:00', winEnd: '15:00', program: '특강' },
      dataWith({ fallbackTemplate, records }),
    );
    expect(result.kind).toBe('split');
    expect(result.deletes).toEqual(['r1']);
    expect(result.updates).toEqual([]);
    // 삽입 블록 1건만
    expect(result.creates).toEqual([
      { timeSlot: '특강', startTime: '13:00', endTime: '15:00', programCategory: '특강' },
    ]);
  });

  it('한쪽만 겹친 기록은 첫 잔여를 update 로 남긴다', () => {
    const fallbackTemplate: TemplateSlot[] = [{ name: '오후2', startTime: '15:00', endTime: '17:30' }];
    const records = [rec({ id: 'r1', timeSlot: '오후2', startTime: '13:30', endTime: '15:30', programCategory: '취미' })];
    const result = planCommonProgramInsert(
      { beneficiaryId: BID, group: 'A', date: DATE, winStart: '15:00', winEnd: '16:00', program: '특강' },
      dataWith({ fallbackTemplate, records }),
    );
    expect(result.kind).toBe('split');
    expect(result.updates).toEqual([
      { id: 'r1', piece: { timeSlot: '오후2', startTime: '13:30', endTime: '15:00', programCategory: '취미' } },
    ]);
    expect(result.deletes).toEqual([]);
    expect(result.creates).toEqual([
      { timeSlot: '특강', startTime: '15:00', endTime: '16:00', programCategory: '특강' },
    ]);
  });

  it('양쪽이 겹친 기록은 첫 잔여 update + 나머지 잔여 create 로 분할한다', () => {
    const fallbackTemplate: TemplateSlot[] = [{ name: '종일', startTime: '13:00', endTime: '17:00' }];
    const records = [rec({ id: 'r1', timeSlot: '종일', startTime: '13:00', endTime: '17:00', programCategory: '돌봄' })];
    const result = planCommonProgramInsert(
      { beneficiaryId: BID, group: 'A', date: DATE, winStart: '14:00', winEnd: '15:00', program: '특강' },
      dataWith({ fallbackTemplate, records }),
    );
    expect(result.kind).toBe('split');
    expect(result.updates).toEqual([
      { id: 'r1', piece: { timeSlot: '종일', startTime: '13:00', endTime: '14:00', programCategory: '돌봄' } },
    ]);
    // 삽입 블록 + 우측 잔여
    expect(result.creates).toEqual([
      { timeSlot: '특강', startTime: '14:00', endTime: '15:00', programCategory: '특강' },
      { timeSlot: '종일', startTime: '15:00', endTime: '17:00', programCategory: '돌봄' },
    ]);
    expect(result.deletes).toEqual([]);
  });

  it('기록이 없는 계획틀 슬롯(계획 블록)의 겹친 잔여는 기록으로 생성(create)된다', () => {
    const fallbackTemplate: TemplateSlot[] = [{ name: '오전', startTime: '09:30', endTime: '12:00' }];
    const result = planCommonProgramInsert(
      { beneficiaryId: BID, group: 'A', date: DATE, winStart: '10:00', winEnd: '11:00', program: '특강' },
      dataWith({ fallbackTemplate }),
    );
    expect(result.kind).toBe('split');
    expect(result.updates).toEqual([]);
    expect(result.deletes).toEqual([]);
    // 삽입 블록 + 좌/우 잔여 2건 (원 프로그램은 빈 문자열)
    expect(result.creates).toEqual([
      { timeSlot: '특강', startTime: '10:00', endTime: '11:00', programCategory: '특강' },
      { timeSlot: '오전', startTime: '09:30', endTime: '10:00', programCategory: '' },
      { timeSlot: '오전', startTime: '11:00', endTime: '12:00', programCategory: '' },
    ]);
  });

  it('송영/점심 슬롯도 계획이 없으면 자동 프로그램명을 넣지 않는다', () => {
    const fallbackTemplate: TemplateSlot[] = [{ name: '오전송영', startTime: '09:00', endTime: '09:30' }];
    const result = planCommonProgramInsert(
      { beneficiaryId: BID, group: 'A', date: DATE, winStart: '09:15', winEnd: '09:45', program: '특강' },
      dataWith({ fallbackTemplate }),
    );
    const remainder = result.creates.find(c => c.timeSlot === '오전송영');
    // 자동 주입 제거: 계획에 program이 없으면 다른 슬롯과 동일하게 빈 문자열
    expect(remainder?.programCategory).toBe('');
  });

  it('계획에 지정된 프로그램명을 잔여에 사용한다', () => {
    const fallbackTemplate: TemplateSlot[] = [{ name: '오후1', startTime: '13:00', endTime: '15:00' }];
    const plans = [plan({ timeSlot: '오후1', clientId: BID, program: '요리' })];
    const result = planCommonProgramInsert(
      { beneficiaryId: BID, group: 'A', date: DATE, winStart: '13:30', winEnd: '14:00', program: '특강' },
      dataWith({ fallbackTemplate, plans }),
    );
    const remainders = result.creates.filter(c => c.timeSlot === '오후1');
    expect(remainders.length).toBe(2);
    expect(remainders.every(r => r.programCategory === '요리')).toBe(true);
  });

  it("status='hidden' 또는 timeSlot='기타' 기록은 무시한다", () => {
    const fallbackTemplate: TemplateSlot[] = [{ name: '오후1', startTime: '13:00', endTime: '15:00' }];
    const records = [
      rec({ id: 'h1', timeSlot: '오후1', startTime: '13:00', endTime: '15:00', status: 'hidden' }),
      rec({ id: 'e1', timeSlot: '기타', startTime: '13:00', endTime: '15:00' }),
    ];
    const result = planCommonProgramInsert(
      { beneficiaryId: BID, group: 'A', date: DATE, winStart: '13:00', winEnd: '15:00', program: '특강' },
      dataWith({ fallbackTemplate, records }),
    );
    // hidden/기타 는 블록에서 제외 → 계획 블록(오후1)이 대신 잡혀 delete 가 아닌 create 경로
    expect(result.deletes).toEqual([]);
  });
});

describe('resolveMemberSlots', () => {
  const tmpl = (id: string, slotName: string): DailyPlanTemplate => ({
    id, orgId: 'o', label: id,
    slots: [{ id: 's', name: slotName, startTime: '08:00', endTime: '09:00' }],
    createdAt: '', updatedAt: '',
  });

  it('계획틀 데이터가 없으면 fallbackTemplate 을 반환한다', () => {
    const fallback: TemplateSlot[] = [{ name: '오전', startTime: '09:30', endTime: '12:00' }];
    expect(resolveMemberSlots(BID, DATE, { monthlyActivities: [], dailyPlanTemplatesData: [], fallbackTemplate: fallback }))
      .toEqual(fallback);
  });

  it('구성원에게 지정된 계획틀이 있으면 그 틀의 슬롯을 사용한다', () => {
    const ma = [{ beneficiaryId: BID, dailyPlanTemplateId: 't2' }] as unknown as BeneficiaryMonthlyActivity[];
    const slots = resolveMemberSlots(BID, DATE, {
      monthlyActivities: ma,
      dailyPlanTemplatesData: [tmpl('t1', 'A'), tmpl('t2', 'B')],
      fallbackTemplate: [],
    });
    expect(slots.map(s => s.name)).toEqual(['B']);
  });

  it('지정 계획틀이 없으면 첫 번째 계획틀로 폴백한다', () => {
    const slots = resolveMemberSlots(BID, DATE, {
      monthlyActivities: [],
      dailyPlanTemplatesData: [tmpl('t1', 'A'), tmpl('t2', 'B')],
      fallbackTemplate: [],
    });
    expect(slots.map(s => s.name)).toEqual(['A']);
  });
});
