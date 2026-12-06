/**
 * activityRecordManagerSelectors — 활동기록 관리 화면 파생 로직 (useActivityRecordManager 에서 분리)
 */
import { describe, it, expect, vi } from 'vitest';
import {
  REQUIRED_SLOTS,
  buildCommonProgramPreview,
  countPendingReview,
  groupByDate,
  listMatchingGroups,
  mergeRecordWrites,
  nextFilterTypes,
  resolveDynamicSlots,
  selectActiveClients,
  sortPlansByTime,
  uniqueProgramNames,
} from '../../lib/activityRecordManagerSelectors';
import type { ActivityRecord } from '../../types/activityRecord';

const record = (id: string, extra: Partial<ActivityRecord> = {}): ActivityRecord => ({
  id, orgId: 'org-1', beneficiaryId: 'b1', beneficiaryName: '김하나', date: '2026-10-05',
  programCategory: '미술', supportContent: '', paymentApproved: false, paymentModified: false,
  createdBy: 'u1', createdAt: '', updatedAt: '', ...extra,
});

describe('nextFilterTypes — 필터 칩 토글', () => {
  it("'all' 을 누르면 다른 선택을 모두 지우고 'all' 만 남긴다", () => {
    expect(nextFilterTypes(['plan', 'record'], 'all')).toEqual(['all']);
  });

  it("'all' 상태에서 개별 칩을 켜면 'all' 이 빠진다", () => {
    expect(nextFilterTypes(['all'], 'plan')).toEqual(['plan']);
  });

  it('켜진 칩을 다시 누르면 꺼지고, 다른 칩은 유지된다', () => {
    expect(nextFilterTypes(['plan', 'record'], 'plan')).toEqual(['record']);
  });

  it("마지막 칩을 끄면 'all' 로 돌아간다", () => {
    expect(nextFilterTypes(['plan'], 'plan')).toEqual(['all']);
  });

  it('입력 배열을 변경하지 않는다', () => {
    const current = ['plan'];
    nextFilterTypes(current, 'record');
    expect(current).toEqual(['plan']);
  });
});

describe('countPendingReview — 확인 대기 뱃지', () => {
  it('확인 완료·숨김·결석은 세지 않고, 대기·상태 없음은 센다', () => {
    const records = [
      { status: 'completed' as const },
      { status: 'hidden' as const },
      { status: 'absent' as const },
      { status: 'pending_review' as const },
      { status: null },
      { status: undefined },
    ];
    expect(countPendingReview(records)).toBe(3);
  });
});

describe('sortPlansByTime', () => {
  it('시작 시각 → 시간대 이름 순으로 정렬하고, 시작 시각이 없으면 맨 앞에 둔다', () => {
    const plans = [
      { id: 'c', startTime: '13:00', timeSlot: '오후1' },
      { id: 'b', startTime: '10:00', timeSlot: '오전B' },
      { id: 'a', startTime: '10:00', timeSlot: '오전A' },
      { id: 'n', startTime: undefined, timeSlot: '미정' },
    ];
    expect(sortPlansByTime(plans).map(p => p.id)).toEqual(['n', 'a', 'b', 'c']);
  });

  it('원본 배열은 그대로 둔다', () => {
    const plans = [{ startTime: '13:00', timeSlot: 'x' }, { startTime: '09:00', timeSlot: 'y' }];
    sortPlansByTime(plans);
    expect(plans[0].startTime).toBe('13:00');
  });
});

describe('groupByDate', () => {
  it('날짜별로 묶고 같은 날짜 안의 순서를 유지한다', () => {
    const grouped = groupByDate([
      { id: 1, date: '2026-10-01' },
      { id: 2, date: '2026-10-02' },
      { id: 3, date: '2026-10-01' },
    ]);
    expect(Object.keys(grouped).sort()).toEqual(['2026-10-01', '2026-10-02']);
    expect(grouped['2026-10-01'].map(x => x.id)).toEqual([1, 3]);
  });
});

describe('listMatchingGroups', () => {
  it('빈 반 이름을 빼고 중복 없이 가나다순으로 돌려준다', () => {
    expect(listMatchingGroups([{ group: '해바라기' }, { group: '' }, { group: '개나리' }, { group: '해바라기' }]))
      .toEqual(['개나리', '해바라기']);
  });
});

describe('selectActiveClients', () => {
  const beneficiaries = [{ id: 'b1' }, { id: 'b2' }, { id: 'b3' }];
  const matchings = [
    { group: 'A', beneficiaryId: 'b1' },
    { group: '', beneficiaryId: 'b2' }, // 반 미배정
    { group: 'B', beneficiaryId: 'b3' },
  ];

  it('반에 배정된 당사자만 남긴다', () => {
    expect(selectActiveClients(beneficiaries, matchings, null).map(b => b.id)).toEqual(['b1', 'b3']);
  });

  it('focusUserId 가 있으면 그 한 명만 (반 배정이 있을 때)', () => {
    expect(selectActiveClients(beneficiaries, matchings, 'b3').map(b => b.id)).toEqual(['b3']);
    expect(selectActiveClients(beneficiaries, matchings, 'b2')).toEqual([]);
  });
});

describe('resolveDynamicSlots', () => {
  it('기관 기본 계획틀이 있으면 그 슬롯 이름, 없거나 비면 REQUIRED_SLOTS', () => {
    expect(resolveDynamicSlots([{ name: '등원' }, { name: '하원' }])).toEqual(['등원', '하원']);
    expect(resolveDynamicSlots([])).toBe(REQUIRED_SLOTS);
    expect(resolveDynamicSlots(undefined)).toBe(REQUIRED_SLOTS);
  });
});

describe('uniqueProgramNames', () => {
  it('빈 프로그램명을 빼고 처음 나온 순서로 중복을 제거한다', () => {
    expect(uniqueProgramNames([
      { programCategory: '미술' }, { programCategory: '' }, { programCategory: '체육' }, { programCategory: '미술' },
    ])).toEqual(['미술', '체육']);
  });
});

describe('buildCommonProgramPreview — 공통 프로그램 미리보기', () => {
  const matchings = [
    { group: 'A', beneficiaryId: 'b2' },
    { group: 'A', beneficiaryId: 'b1' },
    { group: 'B', beneficiaryId: 'b3' },
  ];
  const beneficiaries = [{ id: 'b1', name: '김하나' }, { id: 'b2', name: '이두리' }, { id: 'b3', name: '박세나' }];
  const base = { group: 'A', date: '2026-10-05', winStart: '10:00', winEnd: '11:00', program: ' 미술 ' };

  it('반 구성원별로 신규/조정 요약을 만들고 이름순으로 정렬한다', () => {
    const planMember = vi.fn((id: string) => (id === 'b1'
      ? { kind: 'split' as const, overlapCount: 2 }
      : { kind: 'create' as const, overlapCount: 0 }));

    const preview = buildCommonProgramPreview(base, matchings, beneficiaries, planMember);

    expect(preview).toEqual([
      { beneficiaryId: 'b1', name: '김하나', kind: 'split', changes: ['10:00~11:00 미술 · 2개 시간대 조정'] },
      { beneficiaryId: 'b2', name: '이두리', kind: 'create', changes: ['신규 10:00~11:00 미술'] },
    ]);
    // 프로그램명은 trim 해서 넘긴다, 다른 반(B)은 계산하지 않는다
    expect(planMember).toHaveBeenCalledTimes(2);
    expect(planMember).toHaveBeenCalledWith('b1', '미술');
  });

  it("프로그램명이 비어 있으면 '(프로그램)' 자리표시로 미리 보여준다", () => {
    const preview = buildCommonProgramPreview(
      { ...base, program: '  ' }, matchings, beneficiaries, () => ({ kind: 'create', overlapCount: 0 }),
    );
    expect(preview[0].changes).toEqual(['신규 10:00~11:00 (프로그램)']);
  });

  it.each([
    ['반 미선택', { group: '' }],
    ['날짜 없음', { date: '' }],
    ['시작 없음', { winStart: '' }],
    ['종료 없음', { winEnd: '' }],
    ['시작 ≥ 종료', { winStart: '11:00', winEnd: '11:00' }],
  ])('%s 이면 빈 목록 (계산하지 않음)', (_label, override) => {
    const planMember = vi.fn();
    expect(buildCommonProgramPreview({ ...base, ...override }, matchings, beneficiaries, planMember)).toEqual([]);
    expect(planMember).not.toHaveBeenCalled();
  });

  it('당사자 정보가 없는 구성원은 이름을 빈 문자열로 둔다', () => {
    const preview = buildCommonProgramPreview(
      base, [{ group: 'A', beneficiaryId: 'ghost' }], beneficiaries, () => ({ kind: 'create', overlapCount: 0 }),
    );
    expect(preview[0].name).toBe('');
  });
});

describe('mergeRecordWrites — 공통 프로그램 적용 결과의 낙관적 병합', () => {
  it('삭제 → 수정(있는 기록만) → 생성 순으로 반영한다', () => {
    const prev = [record('r1'), record('r2', { programCategory: '체육' }), record('r3')];
    const merged = mergeRecordWrites(prev, {
      deletedIds: ['r1'],
      updated: new Map([
        ['r2', { programCategory: '미술', status: 'completed' as const }],
        ['missing', { programCategory: '무시됨' }],
      ]),
      created: [record('new-1', { programCategory: '미술' })],
    });

    expect(merged.map(r => r.id)).toEqual(['r2', 'r3', 'new-1']);
    expect(merged.find(r => r.id === 'r2')).toMatchObject({ programCategory: '미술', status: 'completed', beneficiaryName: '김하나' });
  });

  it('실시간 스냅샷이 먼저 도착해 같은 id 가 이미 있으면 중복 없이 덮어쓴다', () => {
    const prev = [record('new-1', { programCategory: '스냅샷' })];
    const merged = mergeRecordWrites(prev, {
      deletedIds: [],
      updated: new Map(),
      created: [record('new-1', { programCategory: '낙관적' })],
    });
    expect(merged).toHaveLength(1);
    expect(merged[0].programCategory).toBe('낙관적');
  });

  it('원본 배열을 변경하지 않는다', () => {
    const prev = [record('r1')];
    mergeRecordWrites(prev, { deletedIds: ['r1'], updated: new Map(), created: [] });
    expect(prev).toHaveLength(1);
  });
});
