/**
 * 회귀 안전망 (Phase 0): 활동기록 "시간 기반" 전환 전/후 월별정산 집계 결과가
 * 동일해야 함을 스냅샷으로 고정한다. Phase 1 에서 슬롯 기반 합산을 기록-시간 합산으로
 * 바꾼 뒤에도 이 스냅샷이 그대로 통과해야 정산 정확성이 보장된다.
 *
 * 데이터는 합성이지만 핵심 경로를 모두 포함한다:
 *  - 명시적 시간이 있는 기록 / 시간이 없어 템플릿 폴백되는 기록
 *  - hidden 기록(집계 제외) / '기타' 일일 메모
 *  - 그룹 계획 + 개인 계획
 */
import { describe, it, expect } from 'vitest';
import { computeDiscrepancies, computeReportData, computeVoucherHours } from '../../hooks/monthlyActivityReport/monthlyReportCalculations';
import { DEFAULT_TEMPLATE } from '../../hooks/monthlyActivityReport/utils';

const D1 = '2026-06-01'; // 월
const D2 = '2026-06-02'; // 화
const days = [new Date(`${D1}T00:00:00`), new Date(`${D2}T00:00:00`)];

const b1: any = { id: 'b1', name: '홍길동', orgId: 'org1', isActive: true };

const recordsByDate = new Map<string, any[]>([
  [D1, [
    { id: 'r1', beneficiaryId: 'b1', beneficiaryName: '홍길동', date: D1, timeSlot: '오전', startTime: '09:30', endTime: '12:00', programCategory: '미술', status: 'completed' },
    { id: 'r2', beneficiaryId: 'b1', beneficiaryName: '홍길동', date: D1, timeSlot: '오후1', startTime: null, endTime: null, programCategory: '체육', status: 'completed' },
    { id: 'r3', beneficiaryId: 'b1', beneficiaryName: '홍길동', date: D1, timeSlot: '오후2', startTime: null, endTime: null, programCategory: '', status: 'hidden' },
    { id: 'r4', beneficiaryId: 'b1', beneficiaryName: '홍길동', date: D1, timeSlot: '기타', programCategory: '', status: 'completed', activityNote: '특이사항 메모' },
  ]],
  [D2, []],
]);

const plansByDate = new Map<string, any[]>([
  [D1, [
    { id: 'p1', date: D1, timeSlot: '오전', group: 'A반', program: '계획미술', startTime: '09:30', endTime: '12:00' },
    { id: 'p2', date: D1, timeSlot: '오후1', clientId: 'b1', program: '계획체육', startTime: '13:00', endTime: '15:00' },
  ]],
]);

const vouchers: any[] = [];

const discrepancyCtx: any = {
  activeClients: [b1],
  vouchers,
  clientMapByName: new Map([['홍길동', b1]]),
  matchingsByClient: new Map([['b1', 'A반']]),
  daysInMonth: days,
  plansByDate,
  recordsByDate,
  holidays: {},
  activeTemplate: DEFAULT_TEMPLATE,
  dailyPlanTemplatesData: [],
  monthlyActivities: [],
};

const getSlotCategory = (program: string) => (program.includes('송영') ? '송영' : '내부');

describe('computeVoucherHours (결제구분 규칙 — 취소 행은 제외만, ADR-0011)', () => {
  const v = (over: Record<string, unknown>) => ({
    paymentType: '정상결제', serviceType: '방과후활동', totalMinutes: 360, ...over,
  }) as any;

  it('정상결제·소급결제는 +시간', () => {
    expect(computeVoucherHours(v({}))).toBe(6);
    expect(computeVoucherHours(v({ paymentType: '소급결제', totalMinutes: 270 }))).toBe(4.5);
  });

  it('승인취소·매입취소는 합계에서 제외한다(0) — 취소 행은 원결제 행 자체라 빼면 두 번 차감된다', () => {
    expect(computeVoucherHours(v({ paymentType: '승인취소' }))).toBe(0);
    expect(computeVoucherHours(v({ paymentType: '매입취소' }))).toBe(0);
  });

  it('인정결제(serviceType)는 0 — 결제구분이 비어 있어도 음수로 내려가지 않는다', () => {
    expect(computeVoucherHours(v({ paymentType: '', serviceType: '인정결제' }))).toBe(0);
  });

  it('totalMinutes 가 없으면 구버전 usedHours(시간 단위)로 폴백한다', () => {
    expect(computeVoucherHours(v({ totalMinutes: 0, usedHours: 4.5 }))).toBe(4.5);
  });
});

describe('월별정산 회귀 스냅샷', () => {
  it('computeDiscrepancies 출력 고정', () => {
    const stats = computeDiscrepancies(discrepancyCtx);
    expect(stats).toMatchSnapshot();
  });

  it('바우처 결제만 있고 계획·기록이 없는 날은 일지누락으로 잡힌다', () => {
    const ctx = {
      ...discrepancyCtx,
      vouchers: [
        // D1: 활동기록 있음 → 시작시간 일자 매칭 정상, 플래그 없음
        { beneficiaryName: '홍길동', paymentType: '정상결제', serviceType: '방과후활동', startTime: '06-01 09:30', approvedAt: '2026-06-01 17:00:00', totalMinutes: 270 },
        // D2: 계획·기록 모두 없음 → 일지누락
        { beneficiaryName: '홍길동', paymentType: '정상결제', serviceType: '방과후활동', startTime: '06-02 09:30', approvedAt: '2026-06-02 17:00:00', totalMinutes: 360 },
      ],
    };
    const stats = computeDiscrepancies(ctx);
    expect(stats.b1.missingRecord).toBe(1);
    expect(stats.b1.missingRecordDates).toEqual(['2026-06-02']);
    expect(stats.b1.firstMissingRecordDate).toBe('2026-06-02');
    // D1 은 기록·결제가 모두 있으므로 결제누락도 아님
    expect(stats.b1.missingVoucher).toBe(0);
  });

  it('결제가 취소만 되고 재결제가 없는 날은 일지누락으로 잡히지 않는다', () => {
    // 실데이터 형태: 취소 행은 원결제 행 자체(양수, 결제구분만 취소) — 별도 정상결제 행이 없다.
    const ctx = {
      ...discrepancyCtx,
      vouchers: [
        { beneficiaryName: '홍길동', paymentType: '승인취소', serviceType: '방과후활동', startTime: '06-02 09:30', approvedAt: '2026-06-02 17:00:00', totalMinutes: 360 },
      ],
    };
    const stats = computeDiscrepancies(ctx);
    expect(stats.b1.missingRecord).toBe(0);
  });

  it('템플릿 슬롯에 없는 추가 기록(삽입/분할 조각)이 시간순 위치로 가산된다', () => {
    // 기존 데이터 + 15:00~16:00 영화(템플릿에 없는 슬롯) 추가
    const extraRecords = new Map<string, any[]>([
      [D1, [
        ...(recordsByDate.get(D1) || []),
        { id: 'r5', beneficiaryId: 'b1', beneficiaryName: '홍길동', date: D1, timeSlot: '특별활동', startTime: '15:00', endTime: '16:00', programCategory: '영화', status: 'completed' },
      ]],
      [D2, []],
    ]);
    const reportCtx: any = {
      daysInMonth: days,
      selectedClient: 'b1',
      plansByDate,
      recordsByDate: extraRecords,
      holidays: {},
      activeTemplate: DEFAULT_TEMPLATE,
      matching: { group: 'A반', beneficiaryId: 'b1' },
      assignedStaff: { name: '김선생' },
      getSlotCategory,
      beneficiaries: [b1],
      dailyPlanTemplatesData: [],
      discrepancies: {},
      monthlyActivities: [],
      cityHoursSettings: [],
      currentMonth: new Date(`${D1}T00:00:00`),
    };
    const report = computeReportData(reportCtx);
    const d1 = report.rows[0] as any;
    // 자동 주입 제거: 송영/점심은 계획·기록이 없으면 표시되지 않음.
    // 추가 기록(영화 15:00)이 시간순(미술 09:30 → 체육 13:00 → 영화 15:00) 위치에 삽입
    expect(d1.recordText.split('\n')).toEqual([
      '09:30~12:00 미술',
      '13:00~15:00 체육',
      '15:00~16:00 영화',
    ]);
    // 총 활동시간 = 미술(2.5) + 체육(2) + 영화(1) = 5.5h (송영/점심 phantom 제거)
    expect(report.totalActivityTime).toBe(5.5);
    expect(d1.dailyInternal).toBe(5.5); // 4.5 + 영화 1h(내부)
  });

  it('computeReportData 출력 고정 (합계/행)', () => {
    const discrepancies = computeDiscrepancies(discrepancyCtx);
    const reportCtx: any = {
      daysInMonth: days,
      selectedClient: 'b1',
      plansByDate,
      recordsByDate,
      holidays: {},
      activeTemplate: DEFAULT_TEMPLATE,
      matching: { group: 'A반', beneficiaryId: 'b1' },
      assignedStaff: { name: '김선생' },
      getSlotCategory,
      beneficiaries: [b1],
      dailyPlanTemplatesData: [],
      discrepancies,
      monthlyActivities: [],
      cityHoursSettings: [],
      currentMonth: new Date(`${D1}T00:00:00`),
    };
    const report = computeReportData(reportCtx);
    // 합계(시간) 위주로 고정 — 정산 정확성의 핵심
    expect({
      totalPlannedTime: report.totalPlannedTime,
      totalInternalTime: report.totalInternalTime,
      totalExternalTime: report.totalExternalTime,
      totalCoopTime: report.totalCoopTime,
      totalTransTime: report.totalTransTime,
      totalActivityTime: report.totalActivityTime,
      programTime: report.programTime,
      rows: report.rows.map((r: any) => ({
        dayStr: r.dayStr,
        planText: r.planText,
        recordText: r.recordText,
        noteText: r.noteText,
        dailyInternal: r.dailyInternal,
        dailyExternal: r.dailyExternal,
        dailyCoop: r.dailyCoop,
        dailyTrans: r.dailyTrans,
      })),
    }).toMatchSnapshot();
  });

  it('숨김 슬롯이 있어도 시간별 미이용 문구를 자동 생성하지 않는다', () => {
    // D2: 숨김 기록만 있고 수기 특이사항 없음 → 옛 동작은 'HH:mm~HH:mm 미이용' 자동 기재
    const hiddenOnlyRecords = new Map<string, any[]>([
      [D1, recordsByDate.get(D1) || []],
      [D2, [
        { id: 'rh', beneficiaryId: 'b1', beneficiaryName: '홍길동', date: D2, timeSlot: '오전', startTime: '09:30', endTime: '12:00', programCategory: '', status: 'hidden' },
      ]],
    ]);
    const reportCtx: any = {
      daysInMonth: days,
      selectedClient: 'b1',
      plansByDate,
      recordsByDate: hiddenOnlyRecords,
      holidays: {},
      activeTemplate: DEFAULT_TEMPLATE,
      matching: { group: 'A반', beneficiaryId: 'b1' },
      assignedStaff: { name: '김선생' },
      getSlotCategory,
      beneficiaries: [b1],
      dailyPlanTemplatesData: [],
      discrepancies: {},
      monthlyActivities: [],
      cityHoursSettings: [],
      currentMonth: new Date(`${D1}T00:00:00`),
    };
    const report = computeReportData(reportCtx);
    const d2row = report.rows.find((r: any) => r.dayStr === '2') as any;
    expect(d2row.noteText).toBe('');
  });

  it('과거에 저장된 자동 미이용 문구는 출력에서 걸러지고, 수기 메모는 유지된다', () => {
    const withLegacyAutoNote = new Map<string, any[]>([
      [D1, [
        ...(recordsByDate.get(D1) || []).filter((r: any) => r.timeSlot !== '기타'),
        // 옛 버전이 저장해 버린 자동 문구
        { id: 'r4', beneficiaryId: 'b1', beneficiaryName: '홍길동', date: D1, timeSlot: '기타', programCategory: '', status: 'completed', activityNote: '09:00~09:30, 10:30~18:00 미이용' },
      ]],
      [D2, [
        // 수기 메모는 그대로 출력되어야 한다
        { id: 'r5', beneficiaryId: 'b1', beneficiaryName: '홍길동', date: D2, timeSlot: '기타', programCategory: '', status: 'completed', activityNote: '14:00~15:00 병원 진료로 미이용' },
      ]],
    ]);
    const reportCtx: any = {
      daysInMonth: days,
      selectedClient: 'b1',
      plansByDate,
      recordsByDate: withLegacyAutoNote,
      holidays: {},
      activeTemplate: DEFAULT_TEMPLATE,
      matching: { group: 'A반', beneficiaryId: 'b1' },
      assignedStaff: { name: '김선생' },
      getSlotCategory,
      beneficiaries: [b1],
      dailyPlanTemplatesData: [],
      discrepancies: {},
      monthlyActivities: [],
      cityHoursSettings: [],
      currentMonth: new Date(`${D1}T00:00:00`),
    };
    const report = computeReportData(reportCtx);
    const d1row = report.rows.find((r: any) => r.dayStr === '1') as any;
    const d2row = report.rows.find((r: any) => r.dayStr === '2') as any;
    expect(d1row.noteText).toBe('');
    expect(d2row.noteText).toBe('14:00~15:00 병원 진료로 미이용');
  });

  it('명시적 결석 기록이 있는 날은 (결) 사유로 표기되고 활동시간은 0이다', () => {
    const absentRecords = new Map<string, any[]>([
      [D1, recordsByDate.get(D1) || []],
      [D2, [
        { id: 'ra', beneficiaryId: 'b1', beneficiaryName: '홍길동', date: D2, programCategory: '', status: 'absent', specialNote: '병결 - 감기' },
      ]],
    ]);
    const reportCtx: any = {
      daysInMonth: days,
      selectedClient: 'b1',
      plansByDate,
      recordsByDate: absentRecords,
      holidays: {},
      activeTemplate: DEFAULT_TEMPLATE,
      matching: { group: 'A반', beneficiaryId: 'b1' },
      assignedStaff: { name: '김선생' },
      getSlotCategory,
      beneficiaries: [b1],
      dailyPlanTemplatesData: [],
      discrepancies: {},
      monthlyActivities: [],
      cityHoursSettings: [],
      currentMonth: new Date(`${D1}T00:00:00`),
    };
    const report = computeReportData(reportCtx);
    const d2row = report.rows.find((r: any) => r.dayStr === '2') as any;
    expect(d2row.noteText).toBe('(결) 병결 - 감기');
    expect(d2row.planText).toBe('');
    expect(d2row.recordText).toBe('');
    expect(d2row.dailyInternal).toBe(0);
    expect(d2row.dailyExternal).toBe(0);
    expect(d2row.dailyCoop).toBe(0);
    expect(d2row.dailyTrans).toBe(0);
  });
});
