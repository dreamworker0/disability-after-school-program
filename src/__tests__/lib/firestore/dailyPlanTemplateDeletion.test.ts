import { describe, it, expect, vi, beforeEach } from 'vitest';
import { getDocs, deleteDoc } from 'firebase/firestore';
import { deleteDailyPlanTemplate } from '../../../lib/firestore/dailyPlanTemplates';

// --- Mock Firestore ---
const mockCommit = vi.fn().mockResolvedValue(undefined);
const mockUpdate = vi.fn();
const callOrder: string[] = [];

vi.mock('firebase/firestore', () => ({
  collection: vi.fn(() => 'mock-collection-ref'),
  doc: vi.fn((_db, colOrId, id) => ({ id: id ?? colOrId })),
  getDocs: vi.fn(),
  addDoc: vi.fn(),
  updateDoc: vi.fn(),
  deleteDoc: vi.fn(async () => { callOrder.push('deleteDoc'); }),
  deleteField: vi.fn(() => 'mock-delete-field'),
  writeBatch: vi.fn(() => ({
    update: (...args: unknown[]) => { callOrder.push('batch.update'); mockUpdate(...args); },
    commit: mockCommit,
  })),
  query: vi.fn(() => 'mock-query-ref'),
  where: vi.fn((field, op, val) => ({ field, op, val })),
  orderBy: vi.fn(),
  serverTimestamp: vi.fn(() => 'mock-timestamp'),
  Timestamp: class {
    toDate() { return new Date(); }
  },
}));

vi.mock('../../../lib/firebase', () => ({ db: {} }));

vi.mock('../../../lib/logger', () => ({
  logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn() },
}));

const asMock = (fn: unknown) => fn as ReturnType<typeof vi.fn>;

const refDoc = (id: string, yearMonth: string) => ({
  id,
  data: () => ({ orgId: 'org1', beneficiaryId: `b-${id}`, yearMonth, dailyPlanTemplateId: 'tmpl1' }),
});

describe('deleteDailyPlanTemplate — 참조 해제 후 삭제', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    callOrder.length = 0;
  });

  it('전 기간 참조를 먼저 해제한 뒤 계획틀을 삭제한다', async () => {
    // 이번 달이 아닌 과거·미래 월 참조도 포함
    asMock(getDocs).mockResolvedValue({
      docs: [refDoc('a1', '2025-01'), refDoc('a2', '2026-12')],
    });

    const result = await deleteDailyPlanTemplate('org1', 'tmpl1');

    expect(result.clearedRefs).toBe(2);
    // 순서 보장: 참조 해제가 부모 삭제보다 먼저여야 재시도가 가능하다
    expect(callOrder).toEqual(['batch.update', 'batch.update', 'deleteDoc']);
    expect(mockUpdate).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ dailyPlanTemplateId: 'mock-delete-field' })
    );
  });

  it('참조 조회에 실패하면 계획틀을 삭제하지 않는다 (fail-closed)', async () => {
    asMock(getDocs).mockRejectedValue(new Error('permission-denied'));

    await expect(deleteDailyPlanTemplate('org1', 'tmpl1')).rejects.toThrow();
    expect(deleteDoc).not.toHaveBeenCalled();
  });

  it('참조 해제(commit)에 실패해도 계획틀을 삭제하지 않는다 (fail-closed)', async () => {
    asMock(getDocs).mockResolvedValue({ docs: [refDoc('a1', '2025-01')] });
    mockCommit.mockRejectedValueOnce(new Error('write failed'));

    await expect(deleteDailyPlanTemplate('org1', 'tmpl1')).rejects.toThrow();
    expect(deleteDoc).not.toHaveBeenCalled();
  });

  it('참조가 없으면 곧바로 삭제한다', async () => {
    asMock(getDocs).mockResolvedValue({ docs: [] });

    const result = await deleteDailyPlanTemplate('org1', 'tmpl1');

    expect(result.clearedRefs).toBe(0);
    expect(callOrder).toEqual(['deleteDoc']);
  });
});
