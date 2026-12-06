import { describe, it, expect, vi, beforeEach } from 'vitest';

// saveVoucherRows 가 기존 모달 저장 동작(필드 형상·행별 yearMonth·청크 배치)을 보존하고,
// 저장 직전에 이미 저장된 결제를 건너뛰는지(업로드 중복 차단) 검증.
const mockSet = vi.fn();
const mockCommit = vi.fn().mockResolvedValue(undefined);
const mockGetDocs = vi.fn();
const mockWhere = vi.fn((field: string, _op: string, value: unknown) => ({ field, value }));

vi.mock('firebase/firestore', () => ({
  collection: vi.fn(() => 'col-ref'),
  doc: vi.fn(() => ({ id: 'doc-id' })),
  getDocs: (...args: unknown[]) => mockGetDocs(...args),
  writeBatch: vi.fn(() => ({ set: mockSet, commit: mockCommit })),
  query: vi.fn((_col: unknown, ...wheres: unknown[]) => ({ wheres })),
  where: (field: string, op: string, value: unknown) => mockWhere(field, op, value),
  serverTimestamp: vi.fn(() => 'ts'),
  // 스키마 import 체인(common.ts)이 런타임에 참조하는 심볼
  Timestamp: class {},
}));
vi.mock('../../../lib/firebase', () => ({ db: {} }));
vi.mock('../../../utils/voucherParserUtils', () => ({
  // 행별 yearMonth 계산은 여기서 담당 — 폴백을 그대로 돌려줘 호출 여부만 검증한다.
  getRowYearMonth: vi.fn((_row: unknown, fallback: string) => fallback),
}));
vi.mock('../../../lib/logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));

import { saveVoucherRows, planVoucherUpload } from '../../../lib/firestore/voucherPayments';

/** 기존 문서 조회 결과 모킹 */
function existingDocs(datas: Record<string, unknown>[]) {
  mockGetDocs.mockResolvedValue({ docs: datas.map(d => ({ data: () => d })) });
}

/** 파서가 만드는 VoucherRow 형상의 실결제 행 */
const row = (over: Record<string, unknown> = {}) => ({
  seq: 1,
  approvedAt: '2026-03-28 17:01:04',
  paymentType: '소급결제',
  businessType: '청소년 발달장애인 방과후활동서비스',
  serviceType: '방과후활동서비스',
  beneficiaryName: '홍길동',
  targetPersonnel: '1인',
  providerName: '김제공',
  amount: 138160,
  usedHours: 8,
  startTime: '03-28 09:05',
  endTime: '03-28 16:55',
  paymentMethod: '전용단말기',
  retroactiveReason: '단말기 오류',
  ...over,
}) as never;

describe('saveVoucherRows', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    existingDocs([]);
  });

  it('각 행을 orgId·yearMonth·uploadedBy·createdAt 형상으로 저장한다', async () => {
    const rows = [{ recipientName: '홍길동', usedHours: 10 } as never];
    const result = await saveVoucherRows('org-1', rows, { uploadedBy: '김관리', fallbackYearMonth: '2026-06' });

    expect(result).toEqual({ saved: 1, skippedDuplicates: 0 });
    expect(mockSet).toHaveBeenCalledTimes(1);
    expect(mockSet).toHaveBeenCalledWith(
      { id: 'doc-id' },
      {
        orgId: 'org-1',
        yearMonth: '2026-06',
        recipientName: '홍길동',
        usedHours: 10,
        uploadedBy: '김관리',
        createdAt: 'ts',
      },
    );
    expect(mockCommit).toHaveBeenCalledTimes(1);
  });

  it('250건 초과 시 청크 배치로 나눠 커밋한다', async () => {
    const rows = Array.from({ length: 300 }, (_, i) => ({ beneficiaryName: `u${i}` } as never));
    const result = await saveVoucherRows('org-1', rows, { uploadedBy: 'x', fallbackYearMonth: '2026-06' });

    expect(result.saved).toBe(300);
    expect(mockSet).toHaveBeenCalledTimes(300);
    // 250 + 50 → 2회 커밋
    expect(mockCommit).toHaveBeenCalledTimes(2);
  });

  it('빈 배열이면 아무것도 커밋하지 않는다', async () => {
    const result = await saveVoucherRows('org-1', [], { uploadedBy: 'x', fallbackYearMonth: '2026-06' });
    expect(result.saved).toBe(0);
    expect(mockCommit).not.toHaveBeenCalled();
  });

  it('행에 orgId 가 주입돼도 서버 orgId 로 덮어써 교차 조직 오염을 막는다', async () => {
    const rows = [{ beneficiaryName: '홍길동', orgId: 'evil-org' } as never];
    await saveVoucherRows('org-1', rows, { uploadedBy: 'x', fallbackYearMonth: '2026-06' });
    const saved = mockSet.mock.calls[0][1];
    expect(saved.orgId).toBe('org-1');
  });

  it('같은 파일을 다시 올리면 아무것도 저장하지 않는다', async () => {
    // 이전 업로드로 저장된 문서(업로드 메타·순번은 달라도 결제 내용이 같다)
    existingDocs([{ ...(row() as object), seq: 99, orgId: 'org-1', yearMonth: '2026-03', uploadedBy: '다른사람', createdAt: 'old' }]);
    const result = await saveVoucherRows('org-1', [row()], { uploadedBy: 'x', fallbackYearMonth: '2026-03' });
    expect(result).toEqual({ saved: 0, skippedDuplicates: 1 });
    expect(mockCommit).not.toHaveBeenCalled();
  });

  it('개수 기준: 파일 안 같은 행 2개, 저장된 것 1개면 1개만 저장한다', async () => {
    existingDocs([row() as object as Record<string, unknown>]);
    const result = await saveVoucherRows('org-1', [row({ seq: 1 }), row({ seq: 2 })], { uploadedBy: 'x', fallbackYearMonth: '2026-03' });
    expect(result).toEqual({ saved: 1, skippedDuplicates: 1 });
    expect(mockSet).toHaveBeenCalledTimes(1);
  });

  it('정본(레거시) 필드명으로 저장된 문서와도 같은 결제로 판정한다', async () => {
    existingDocs([{
      approvedAt: '2026-03-28 17:01:04', paymentType: '소급결제', serviceType: '청소년 발달장애인 방과후활동서비스',
      beneficiaryName: '홍 길동', headcount: '1인', staffName: '김제공', amount: 138160, totalMinutes: 480,
      startTime: '03-28 09:05', endTime: '03-28 16:55', paymentMethod: '전용단말기', retroReason: '단말기 오류',
      orgId: 'org-1', yearMonth: '2026-03', uploadedBy: 'uid-1', uploadedAt: 'old',
    }]);
    const result = await saveVoucherRows('org-1', [row()], { uploadedBy: 'x', fallbackYearMonth: '2026-03' });
    expect(result).toEqual({ saved: 0, skippedDuplicates: 1 });
  });

  it('결제구분이 다른 행(원결제가 승인취소로 바뀐 행)은 다른 결제로 본다', async () => {
    existingDocs([row({ paymentType: '정상결제' }) as object as Record<string, unknown>]);
    const result = await saveVoucherRows('org-1', [row({ paymentType: '승인취소' })], { uploadedBy: 'x', fallbackYearMonth: '2026-03' });
    expect(result.saved).toBe(1);
  });

  it('기존 문서 조회가 실패하면 아무것도 저장하지 않고 예외를 던진다', async () => {
    mockGetDocs.mockRejectedValue(new Error('permission-denied'));
    await expect(saveVoucherRows('org-1', [row()], { uploadedBy: 'x', fallbackYearMonth: '2026-03' })).rejects.toThrow('permission-denied');
    expect(mockSet).not.toHaveBeenCalled();
    expect(mockCommit).not.toHaveBeenCalled();
  });
});

describe('planVoucherUpload', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    existingDocs([]);
  });

  it('조회는 항상 orgId 로 격리하고, 행의 서비스월과 승인월을 모두 확인한다', async () => {
    // 서비스월(폴백 2026-03) + 승인일시 월(2026-04 — 소급결제)
    await planVoucherUpload('org-1', [row({ approvedAt: '2026-04-02 10:00:00' })], '2026-03');
    const months = mockWhere.mock.calls.filter(c => c[0] === 'yearMonth').map(c => c[2]).sort();
    expect(months).toEqual(['2026-03', '2026-04']);
    const orgFilters = mockWhere.mock.calls.filter(c => c[0] === 'orgId').map(c => c[2]);
    expect(orgFilters).toEqual(['org-1', 'org-1']);
  });

  it('일부만 저장돼 있으면 새 행과 중복 건수를 나눠 돌려준다', async () => {
    existingDocs([row() as object as Record<string, unknown>]);
    const plan = await planVoucherUpload('org-1', [row(), row({ approvedAt: '2026-03-27 17:00:00', startTime: '03-27 09:00' })], '2026-03');
    expect(plan.duplicateCount).toBe(1);
    expect(plan.newRows).toHaveLength(1);
  });
});
