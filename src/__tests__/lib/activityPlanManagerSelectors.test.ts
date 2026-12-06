/**
 * activityPlanManagerSelectors — 활동계획 관리 화면 순수 로직 (useActivityPlanManager 에서 분리)
 */
import { describe, it, expect } from 'vitest';
import {
  buildGroupModalInit,
  buildGroupPlans,
  commonInputProbePlan,
  filterMatchingsByTemplate,
  findNewProgramNames,
  findStaffName,
  mergeRefetchedDates,
  planToFormData,
  plansForDay,
  stripFieldsForPlanType,
  uniqueDates,
  uniqueMatchingGroups,
} from '../../lib/activityPlanManagerSelectors';
import type { ActivityPlan } from '../../types/activityPlan';
import type { BeneficiaryMonthlyActivity } from '../../types/beneficiaryMonthlyActivity';
import type { ClassMatching } from '../../types/classMatching';
import type { DailyPlanTemplate } from '../../types/dailyPlanTemplate';

const plan = (id: string, extra: Partial<ActivityPlan> = {}): ActivityPlan => ({
  id, orgId: 'org-1', date: '2026-10-05', createdBy: 'u1', createdAt: '', updatedAt: '', ...extra,
});
const matching = (beneficiaryId: string, group: string): ClassMatching => ({
  id: `m-${beneficiaryId}`, organizationId: 'org-1', yearMonth: '2026-10', group, beneficiaryId, staffId: 's1',
});
const activity = (beneficiaryId: string, dailyPlanTemplateId?: string): BeneficiaryMonthlyActivity => ({
  id: `a-${beneficiaryId}`, orgId: 'org-1', beneficiaryId, yearMonth: '2026-10', dailyPlanTemplateId,
  cityHoursEnabled: false, updatedAt: '',
});
const slot = (name: string, startTime: string, endTime: string) => ({ id: `s-${name}`, name, startTime, endTime });
// 2026-10-05 은 월요일(1), 2026-10-06 은 화요일(2)
const BASIC: DailyPlanTemplate = {
  id: 't-basic', orgId: 'org-1', label: '기본형', createdAt: '', updatedAt: '',
  slots: [slot('오전', '10:00', '12:00'), slot('오후', '13:00', '15:00')],
  slotsByWeekday: { 2: [slot('오전', '10:00', '12:00')] },
};
const SHORT: DailyPlanTemplate = {
  id: 't-short', orgId: 'org-1', label: '단시간형', createdAt: '', updatedAt: '',
  slots: [slot('오후', '13:00', '14:00')],
};
const MON = new Date(2026, 9, 5);
const TUE = new Date(2026, 9, 6);

// 반 A: b1·b2 는 기본형, b3 는 단시간형 / b4 는 반 B
const MATCHINGS = [matching('b1', 'A'), matching('b2', 'A'), matching('b3', 'A'), matching('b4', 'B')];
const ACTIVITIES = [activity('b1', 't-basic'), activity('b2', 't-basic'), activity('b3', 't-short'), activity('b4', 't-basic')];

describe('filterMatchingsByTemplate', () => {
  it('그 달 해당 계획틀이 지정된 매칭만 남긴다 (월 활동이 없으면 제외)', () => {
    const ms = [...MATCHINGS, matching('b9', 'A')];
    expect(filterMatchingsByTemplate(ms, ACTIVITIES, 't-basic').map(m => m.beneficiaryId)).toEqual(['b1', 'b2', 'b4']);
    expect(filterMatchingsByTemplate(ms, ACTIVITIES, 't-short').map(m => m.beneficiaryId)).toEqual(['b3']);
  });
});

describe('uniqueMatchingGroups', () => {
  it('빈 반 이름을 빼고 중복 없이 정렬한다', () => {
    expect(uniqueMatchingGroups([{ group: 'B' }, { group: '' }, { group: 'A' }, { group: 'B' }])).toEqual(['A', 'B']);
  });
});

describe('findNewProgramNames — 미등록 프로그램 판별', () => {
  it('분류표에 없는 이름만, 중복 없이 처음 나온 순서로', () => {
    const known = new Set(['미술']);
    expect(findNewProgramNames(
      [{ program: '도예' }, { program: '미술' }, { program: null }, { program: '' }, { program: '도예' }, { program: '체육' }],
      known,
    )).toEqual(['도예', '체육']);
  });

  it('비활성 프로그램도 분류표에 있으면 신규가 아니다 (호출 측이 전체 이름을 넘긴다)', () => {
    expect(findNewProgramNames([{ program: '옛 프로그램' }], new Set(['옛 프로그램']))).toEqual([]);
  });
});

describe('plansForDay·findStaffName', () => {
  it('그 날짜 계획만', () => {
    expect(plansForDay([plan('p1'), plan('p2', { date: '2026-10-06' })], MON).map(p => p.id)).toEqual(['p1']);
  });

  it('직원 이름: uid 없음 → 직원 미지정, 못 찾음 → 알수없음, id 또는 uid 로 찾는다', () => {
    const employees = [{ id: 'e1', name: '김직원' }, { uid: 'e2', name: '이직원' }];
    expect(findStaffName(employees, undefined)).toBe('직원 미지정');
    expect(findStaffName(employees, 'e1')).toBe('김직원');
    expect(findStaffName(employees, 'e2')).toBe('이직원');
    expect(findStaffName(employees, 'zz')).toBe('알수없음');
  });
});

describe('날짜 부분 재조회', () => {
  it('uniqueDates: 빈 값·중복 제거', () => {
    expect(uniqueDates(['2026-10-05', undefined, null, '', '2026-10-05', '2026-10-06'])).toEqual(['2026-10-05', '2026-10-06']);
  });

  it('mergeRefetchedDates: 해당 날짜 계획은 새로 받은 것으로 대체, 다른 날짜는 유지', () => {
    const prev = [plan('old-5'), plan('keep-7', { date: '2026-10-07' }), plan('old-6', { date: '2026-10-06' })];
    const fresh = [plan('new-5'), plan('new-6', { date: '2026-10-06' })];
    expect(mergeRefetchedDates(prev, ['2026-10-05', '2026-10-06'], fresh).map(p => p.id)).toEqual(['keep-7', 'new-5', 'new-6']);
  });

  it('새로 받은 게 없으면 그 날짜 계획은 비워진다 (다른 화면에서 삭제된 경우)', () => {
    expect(mergeRefetchedDates([plan('gone')], ['2026-10-05'], [])).toEqual([]);
  });
});

describe('buildGroupModalInit — 반 계획 모달 초기값', () => {
  const ids = () => { let n = 0; return () => `cs-${++n}`; };

  it('반 구성원이 쓰는 계획틀별로 그 날 슬롯 프로그램을 채운다 (구성원 첫 명 기준)', () => {
    const plans = [
      plan('p1', { group: 'A', beneficiaryId: 'b1', timeSlot: '오전', program: '미술' }),
      plan('p2', { group: 'A', beneficiaryId: 'b2', timeSlot: '오후', program: '다른 구성원 것' }),
      plan('p3', { group: 'A', beneficiaryId: 'b3', timeSlot: '오후', program: '체육' }),
      plan('p4', { group: 'B', beneficiaryId: 'b4', timeSlot: '오후', program: '다른 반' }),
      plan('p5', { group: 'A', beneficiaryId: 'b1', timeSlot: '오후', program: '다른 날', date: '2026-10-06' }),
    ];
    const { formData } = buildGroupModalInit(
      { date: MON, group: 'A', plans, classMatchings: MATCHINGS, beneficiaryActivities: ACTIVITIES, templates: [BASIC, SHORT] },
      ids(),
    );
    expect(formData).toEqual({
      't-basic': { 오전: '미술', 오후: '' },
      't-short': { 오후: '체육' },
    });
  });

  it('요일별 슬롯을 따른다 (화요일 기본형은 오전만)', () => {
    const { formData } = buildGroupModalInit(
      { date: TUE, group: 'A', plans: [], classMatchings: MATCHINGS, beneficiaryActivities: ACTIVITIES, templates: [BASIC, SHORT] },
      ids(),
    );
    expect(Object.keys(formData['t-basic'])).toEqual(['오전']);
  });

  it('계획틀 밖 시간대에 저장된 계획은 임의 슬롯으로 시드한다 (구버전 planTitle 포함)', () => {
    const plans = [
      plan('x1', { group: 'A', beneficiaryId: 'b1', timeSlot: '저녁', startTime: '17:00', endTime: '18:00', program: '요리' }),
      plan('x2', { group: 'A', beneficiaryId: 'b1', timeSlot: '야간', planTitle: '구버전 제목' }),
      plan('x3', { group: 'A', beneficiaryId: 'b1', timeSlot: '빈칸' }), // 프로그램 없음 → 제외
    ];
    const { customSlots } = buildGroupModalInit(
      { date: MON, group: 'A', plans, classMatchings: MATCHINGS, beneficiaryActivities: ACTIVITIES, templates: [BASIC] },
      ids(),
    );
    expect(customSlots['t-basic']).toEqual([
      { id: 'cs-1', name: '저녁', startTime: '17:00', endTime: '18:00', program: '요리' },
      { id: 'cs-2', name: '야간', startTime: '', endTime: '', program: '구버전 제목' },
    ]);
  });

  it('계획틀 문서가 없으면 그 틀은 건너뛴다', () => {
    const { formData } = buildGroupModalInit(
      { date: MON, group: 'A', plans: [], classMatchings: MATCHINGS, beneficiaryActivities: ACTIVITIES, templates: [BASIC] },
      ids(),
    );
    expect(Object.keys(formData)).toEqual(['t-basic']);
  });
});

describe('buildGroupPlans — 반 계획 저장 데이터', () => {
  const ctx = { date: MON, group: 'A', classMatchings: MATCHINGS, beneficiaryActivities: ACTIVITIES, templates: [BASIC, SHORT] };

  it('계획틀 슬롯 입력을 그 틀을 쓰는 구성원마다 펼치고, 공백 프로그램은 저장하지 않는다', () => {
    const plans = buildGroupPlans(ctx, {
      't-basic': { 오전: ' 미술 ', 오후: '  ' },
      't-short': { 오후: '체육' },
    }, {});
    expect(plans).toEqual([
      { date: '2026-10-05', group: 'A', beneficiaryId: 'b1', timeSlot: '오전', program: '미술' },
      { date: '2026-10-05', group: 'A', beneficiaryId: 'b2', timeSlot: '오전', program: '미술' },
      { date: '2026-10-05', group: 'A', beneficiaryId: 'b3', timeSlot: '오후', program: '체육' },
    ]);
  });

  it('그 날 요일에 없는 슬롯 입력은 무시한다 (화요일 기본형에는 오후가 없다)', () => {
    const plans = buildGroupPlans({ ...ctx, date: TUE }, { 't-basic': { 오전: '미술', 오후: '체육' } }, {});
    expect(plans.map(p => p.timeSlot)).toEqual(['오전', '오전']);
  });

  it('임의 슬롯은 이름·프로그램·시작·종료가 모두 있어야 자체 시간을 가진 계획이 된다', () => {
    const plans = buildGroupPlans(ctx, {}, {
      't-short': [
        { name: ' 저녁 ', startTime: '17:00', endTime: '18:00', program: ' 요리 ' },
        { name: '시간없음', startTime: '', endTime: '18:00', program: '요리' },
        { name: '', startTime: '17:00', endTime: '18:00', program: '요리' },
        { name: '프로그램없음', startTime: '17:00', endTime: '18:00', program: ' ' },
      ],
    });
    expect(plans).toEqual([
      { date: '2026-10-05', group: 'A', beneficiaryId: 'b3', timeSlot: '저녁', program: '요리', startTime: '17:00', endTime: '18:00' },
    ]);
  });
});

describe('단건 계획 폼', () => {
  it('planToFormData: 빈 값은 기본값(신체활동지원·09:00~12:00·오전)으로', () => {
    expect(planToFormData(plan('p1'))).toEqual({
      date: '2026-10-05', activityType: '신체활동지원', startTime: '09:00', endTime: '12:00',
      beneficiaryId: '', staffUid: '', group: '', program: '', timeSlot: '오전',
    });
    expect(planToFormData(plan('p2', { group: 'A', program: '미술', timeSlot: '오후', staffUid: 's1' })))
      .toMatchObject({ group: 'A', program: '미술', timeSlot: '오후', staffUid: 's1' });
  });

  it('stripFieldsForPlanType: 1:1 은 반·프로그램·시간대를, 반 계획은 시작·종료·활동유형을 지운다', () => {
    const form = { date: '2026-10-05', group: 'A', program: '미술', timeSlot: '오전', startTime: '09:00', endTime: '12:00', activityType: '신체활동지원', beneficiaryId: 'b1', staffUid: 's1' };
    expect(stripFieldsForPlanType(form, '1:1')).toEqual({ date: '2026-10-05', startTime: '09:00', endTime: '12:00', activityType: '신체활동지원', beneficiaryId: 'b1', staffUid: 's1' });
    expect(stripFieldsForPlanType(form, 'group')).toEqual({ date: '2026-10-05', group: 'A', program: '미술', timeSlot: '오전', beneficiaryId: 'b1', staffUid: 's1' });
    expect(form.group).toBe('A'); // 원본 불변
  });

  it('commonInputProbePlan: 프로그램명만 담은 판별용 계획', () => {
    const probe = commonInputProbePlan('2026-10-05', '미술');
    expect(probe).toMatchObject({ date: '2026-10-05', program: '미술', status: 'planned', beneficiaryId: null });
    expect(findNewProgramNames([probe], new Set())).toEqual(['미술']);
  });
});
