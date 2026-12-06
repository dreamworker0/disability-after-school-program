/**
 * computeCityReportData 단위 테스트 — 국비/시비 재원 분할 계산 코어(기존 테스트 전무).
 *
 * assignFundSources 자체는 assignFundSources.test.ts 가 다루므로 중복하지 않고,
 * 그 위 레이어(시비 적용 판정, 시비 시간 이력 선택, 카테고리×재원 합계, 행 매핑,
 * 이용자 할당시간 이력의 월 경계)를 검증한다.
 */
import { describe, it, expect } from 'vitest';
import { computeCityReportData } from '../../../hooks/monthlyActivityReport/computeCityReportData';
import type { FlatSlot, SlotCategory } from '../../../hooks/monthlyActivityReport/utils';

const mkSlot = (
  date: string, startTime: string, endTime: string, hours: number,
  category: SlotCategory = '내부', program = '활동',
): FlatSlot => ({ date, dayStr: String(Number(date.slice(8))), dayOfWeek: '월', provider: 'P', startTime, endTime, category, program, hours });

const mkRow = (date: string, recordSlots: FlatSlot[] = [], planSlots: FlatSlot[] = []): any => ({
  date: new Date(`${date}T00:00:00`),
  dayStr: String(Number(date.slice(8))),
  dayOfWeek: '월',
  provider: 'P',
  planText: '', recordText: '', noteText: '',
  dailyInternal: 0, dailyExternal: 0, dailyCoop: 0, dailyTrans: 0,
  flatPlanSlots: planSlots,
  flatRecordSlots: recordSlots,
});

const b1: any = { id: 'b1', name: '홍길동', allottedHours: 4, cityHours: null, isActive: true };

function makeCtx(over: Record<string, unknown> = {}): any {
  return {
    generatedRows: [],
    selectedClient: 'b1',
    beneficiaries: [b1],
    monthlyActivities: [{ beneficiaryId: 'b1', cityHoursEnabled: true }],
    cityHoursSettings: [],
    currentMonth: new Date('2026-06-01T00:00:00'),
    tPlanned: 0,
    reducedHoursReason: '',
    ...over,
  };
}

describe('computeCityReportData — 시비 적용 판정', () => {
  it('월별 시비 토글이 꺼져 있으면 설정이 있어도 null', () => {
    const out = computeCityReportData(makeCtx({
      monthlyActivities: [{ beneficiaryId: 'b1', cityHoursEnabled: false }],
      cityHoursSettings: [{ id: 's1', effectiveFrom: '2026-01', cityHours: 30 }],
    }));
    expect(out).toBeNull();
  });

  it('토글이 켜져 있어도 시비 시간이 없거나 0 이하면 null', () => {
    expect(computeCityReportData(makeCtx())).toBeNull(); // 설정·이용자 시비 모두 없음
    expect(computeCityReportData(makeCtx({
      cityHoursSettings: [{ id: 's1', effectiveFrom: '2026-01', cityHours: 0 }],
    }))).toBeNull();
  });
});

describe('computeCityReportData — 시비 시간 이력 선택', () => {
  it('현재 월 이하 effectiveFrom 중 가장 최근 설정을 쓰고, 미래 설정은 무시한다', () => {
    const out = computeCityReportData(makeCtx({
      cityHoursSettings: [
        { id: 's1', effectiveFrom: '2026-01', cityHours: 20 },
        { id: 's2', effectiveFrom: '2026-06', cityHours: 30 },
        { id: 's3', effectiveFrom: '2026-07', cityHours: 40 }, // 미래 — 무시
      ],
    }));
    expect(out?.cityHours).toBe(30);
  });

  it('기관 설정 이력이 없으면 이용자 고정 cityHours 로 폴백한다', () => {
    const out = computeCityReportData(makeCtx({
      beneficiaries: [{ ...b1, cityHours: 25 }],
    }));
    expect(out?.cityHours).toBe(25);
  });
});

describe('computeCityReportData — 국비 한도 분할과 합계', () => {
  // 국비 한도 4h. 6/1 내부 3h → 전부 국비. 6/2 내부 2h → 1h 국 + 1h 시(경계 분할),
  // 6/2 송영 0.5h → 전부 시.
  const settings = [{ id: 's1', effectiveFrom: '2026-01', cityHours: 30 }];
  const rows = [
    mkRow('2026-06-01', [mkSlot('2026-06-01', '09:00', '12:00', 3, '내부', '미술')]),
    mkRow('2026-06-02', [
      mkSlot('2026-06-02', '13:00', '15:00', 2, '내부', '체육'),
      mkSlot('2026-06-02', '17:30', '18:00', 0.5, '송영', '송영서비스'),
    ]),
  ];

  it('카테고리×재원 합계가 정확하다', () => {
    const out = computeCityReportData(makeCtx({ generatedRows: rows, cityHoursSettings: settings, tPlanned: 5.5 }))!;
    expect(out.totals.내부).toEqual({ 합계: 5, 국비: 4, 시비: 1 });
    expect(out.totals.송영).toEqual({ 합계: 0.5, 국비: 0, 시비: 0.5 });
    expect(out.totals.외부).toEqual({ 합계: 0, 국비: 0, 시비: 0 });
    expect(out.programTime).toBe(5);      // 송영 제외
    expect(out.transTime).toBe(0.5);
    expect(out.totalActivityTime).toBe(5.5);
    expect(out.totalPlannedTime).toBe(5.5);
    expect(out.allottedHours).toBe(4);
  });

  it('경계를 가로지르는 슬롯은 분할되어 날짜별 행에 매핑된다', () => {
    const out = computeCityReportData(makeCtx({ generatedRows: rows, cityHoursSettings: settings }))!;
    expect(out.rows).toHaveLength(2);
    const day2 = out.rows[1];
    expect(day2.recordSlots).toHaveLength(3);
    expect(day2.recordSlots[0]).toMatchObject({ fund: '국', startTime: '13:00', endTime: '14:00', hours: 1 });
    expect(day2.recordSlots[1]).toMatchObject({ fund: '시', startTime: '14:00', endTime: '15:00', hours: 1 });
    expect(day2.recordSlots[2]).toMatchObject({ fund: '시', category: '송영' });
    // 슬롯이 없는 날(휴일 등)은 빈 배열
    expect(out.rows[0].planSlots).toEqual([]);
  });
});

describe('computeCityReportData — 이용자 할당시간 이력(월 경계)', () => {
  const withHistory = {
    ...b1,
    history: [{ appliedYearMonth: '2026-06', allottedHours: 2, cityHours: null, isActive: true, updatedAt: '2026-05-31' }],
  };
  const settings = [{ id: 's1', effectiveFrom: '2026-01', cityHours: 30 }];

  it('이력 적용 월(6월)에는 이력의 할당시간이 국비 한도가 된다', () => {
    const out = computeCityReportData(makeCtx({
      beneficiaries: [withHistory], cityHoursSettings: settings,
      currentMonth: new Date('2026-06-01T00:00:00'),
    }))!;
    expect(out.allottedHours).toBe(2);
  });

  it('이력 적용 전 월(5월)에는 기본 필드 할당시간을 쓴다', () => {
    const out = computeCityReportData(makeCtx({
      beneficiaries: [withHistory], cityHoursSettings: settings,
      currentMonth: new Date('2026-05-01T00:00:00'),
    }))!;
    expect(out.allottedHours).toBe(4);
  });
});
