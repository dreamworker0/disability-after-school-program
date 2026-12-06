import { describe, it, expect } from 'vitest';
import { buildSlotResolver, type MonthSlotData } from '../../lib/excel/activityRecordTemplateSlots';
import type { DailyPlanTemplate } from '../../types/dailyPlanTemplate';
import type { ActivityPlan } from '../../types/activityPlan';
import type { ClassMatching } from '../../types/classMatching';
import type { BeneficiaryMonthlyActivity } from '../../types/beneficiaryMonthlyActivity';

const BEN_A = 'ben-a';
const BEN_B = 'ben-b';

const slot = (id: string, name: string) => ({ id, name, startTime: '09:00', endTime: '10:00' });

const TEMPLATE_SHORT: DailyPlanTemplate = {
  id: 'tpl-short',
  orgId: 'org-1',
  label: '단시간형',
  // 오후송영 없는 하루틀
  slots: [slot('s1', '오전송영'), slot('s2', '오전'), slot('s3', '점심'), slot('s4', '오후1')],
  createdAt: '',
  updatedAt: '',
};

const plan = (over: Partial<ActivityPlan>): ActivityPlan => ({
  id: 'p', orgId: 'org-1', date: '2026-06-01',
  group: null, dailyPlanTemplateLabel: null, program: null, programId: null, timeSlot: null,
  staffUid: null, beneficiaryId: null, startTime: null, endTime: null, activityType: null,
  clientId: null, clientName: null, status: 'planned', programCategory: null,
  substituteStaffUid: null, substituteStaffName: null, recordDetail: null, note: null, planTitle: null,
  createdBy: '', createdAt: '', updatedAt: '',
  ...over,
});

const matching = (beneficiaryId: string, group: string): ClassMatching =>
  ({ id: 'm', yearMonth: '2026-06', group, beneficiaryId } as ClassMatching);

const monthlyActivity = (beneficiaryId: string, dailyPlanTemplateId?: string): BeneficiaryMonthlyActivity =>
  ({ id: 'a', orgId: 'org-1', beneficiaryId, yearMonth: '2026-06', dailyPlanTemplateId, cityHoursEnabled: false, updatedAt: '' } as BeneficiaryMonthlyActivity);

const makeResolver = (data: Partial<MonthSlotData>, opts?: {
  templates?: DailyPlanTemplate[];
  orgDefaultSlots?: { id: string; name: string; startTime: string; endTime: string }[];
  beneficiaryIds?: string[];
}) => buildSlotResolver({
  beneficiaryIds: opts?.beneficiaryIds ?? [BEN_A, BEN_B],
  monthData: new Map([['2026-06', { plans: [], classMatchings: [], monthlyActivities: [], ...data }]]),
  templates: opts?.templates ?? [TEMPLATE_SHORT],
  orgDefaultSlots: opts?.orgDefaultSlots,
});

describe('buildSlotResolver', () => {
  it('개인 하루틀이 있으면 그 슬롯만 생성한다 (오후송영 미사용 이용자에게 오후송영 행이 안 나옴)', () => {
    const resolve = makeResolver({ monthlyActivities: [monthlyActivity(BEN_A, 'tpl-short')] });
    expect(resolve(0, '2026-06-01')).toEqual([
      { slot: '오전송영', program: undefined },
      { slot: '오전', program: undefined },
      { slot: '점심', program: undefined },
      { slot: '오후1', program: undefined },
    ]);
  });

  it('반(그룹) 공통 계획의 프로그램명을 해당 슬롯에 미리 채운다', () => {
    const resolve = makeResolver({
      classMatchings: [matching(BEN_A, '1반')],
      monthlyActivities: [monthlyActivity(BEN_A, 'tpl-short')],
      plans: [plan({ date: '2026-06-01', group: '1반', timeSlot: '오전', program: '미술교실' })],
    });
    const rows = resolve(0, '2026-06-01');
    expect(rows?.find(r => r.slot === '오전')?.program).toBe('미술교실');
  });

  it('다른 반의 계획은 채우지 않는다', () => {
    const resolve = makeResolver({
      classMatchings: [matching(BEN_A, '1반')],
      monthlyActivities: [monthlyActivity(BEN_A, 'tpl-short')],
      plans: [plan({ date: '2026-06-01', group: '2반', timeSlot: '오전', program: '음악교실' })],
    });
    expect(resolve(0, '2026-06-01')?.find(r => r.slot === '오전')?.program).toBeUndefined();
  });

  it('개인(clientId) 계획도 프로그램명을 채운다', () => {
    const resolve = makeResolver({
      monthlyActivities: [monthlyActivity(BEN_A, 'tpl-short')],
      plans: [plan({ date: '2026-06-01', clientId: BEN_A, timeSlot: '오후1', planTitle: '개별활동' })],
    });
    expect(resolve(0, '2026-06-01')?.find(r => r.slot === '오후1')?.program).toBe('개별활동');
  });

  it('하루틀에 없는 계획 슬롯(삽입 일정)은 행으로 추가한다', () => {
    const resolve = makeResolver({
      classMatchings: [matching(BEN_A, '1반')],
      monthlyActivities: [monthlyActivity(BEN_A, 'tpl-short')],
      plans: [plan({ date: '2026-06-01', group: '1반', timeSlot: '오후2', program: '특별활동' })],
    });
    const rows = resolve(0, '2026-06-01');
    expect(rows?.map(r => r.slot)).toEqual(['오전송영', '오전', '점심', '오후1', '오후2']);
    expect(rows?.find(r => r.slot === '오후2')?.program).toBe('특별활동');
  });

  it('개인 하루틀이 없으면 기관 기본틀 슬롯을 사용한다', () => {
    const resolve = makeResolver({}, { orgDefaultSlots: [slot('o1', '오전'), slot('o2', '오후1')] });
    expect(resolve(0, '2026-06-01')?.map(r => r.slot)).toEqual(['오전', '오후1']);
  });

  it('계획·하루틀·기본틀이 모두 없으면 null (호출 측 기본 시간대 폴백)', () => {
    const resolve = makeResolver({});
    expect(resolve(0, '2026-06-01')).toBeNull();
  });

  it('하루틀은 없지만 계획이 있으면 계획 슬롯만 생성한다', () => {
    const resolve = makeResolver({
      classMatchings: [matching(BEN_A, '1반')],
      plans: [
        plan({ date: '2026-06-01', group: '1반', timeSlot: '오후1', program: 'B활동' }),
        plan({ date: '2026-06-01', group: '1반', timeSlot: '오전', program: 'A활동' }),
      ],
    });
    // 표준 슬롯 순서(오전 → 오후1)로 정렬된다
    expect(resolve(0, '2026-06-01')).toEqual([
      { slot: '오전', program: 'A활동' },
      { slot: '오후1', program: 'B활동' },
    ]);
  });

  it('범위 밖의 달이나 알 수 없는 이용자 인덱스는 null 이다', () => {
    const resolve = makeResolver({ monthlyActivities: [monthlyActivity(BEN_A, 'tpl-short')] });
    expect(resolve(0, '2026-07-01')).toBeNull();
    expect(resolve(99, '2026-06-01')).toBeNull();
  });

  it('요일별 override 가 있으면 해당 요일 슬롯을 사용한다', () => {
    const tpl: DailyPlanTemplate = {
      ...TEMPLATE_SHORT,
      id: 'tpl-wd',
      // 2026-06-05 는 금요일(5) → 오전만
      slotsByWeekday: { 5: [slot('w1', '오전')] },
    };
    const resolve = makeResolver(
      { monthlyActivities: [monthlyActivity(BEN_A, 'tpl-wd')] },
      { templates: [tpl] },
    );
    expect(resolve(0, '2026-06-05')?.map(r => r.slot)).toEqual(['오전']);
    expect(resolve(0, '2026-06-01')?.map(r => r.slot)).toEqual(['오전송영', '오전', '점심', '오후1']);
  });
});
