import { describe, it, expect, vi, beforeEach } from 'vitest';
import { getCountFromServer, getDocs, where } from 'firebase/firestore';
import { deleteBeneficiary } from '../../../lib/firestore/beneficiaries';
import { BeneficiaryDeletionBlockedError } from '../../../lib/firestore/beneficiaryDeletionGuard';
import { CASCADE_BENEFICIARY_REFERENCES } from '../../../lib/firestore/beneficiaryReferences';

const mockCommit = vi.fn().mockResolvedValue(undefined);
const mockBatchDelete = vi.fn();

vi.mock('firebase/firestore', () => ({
  collection: vi.fn((_db, name) => ({ name })),
  doc: vi.fn((_db, colOrId, id) => ({ id: id ?? colOrId })),
  getDoc: vi.fn(),
  getDocs: vi.fn(),
  getCountFromServer: vi.fn(),
  addDoc: vi.fn(),
  updateDoc: vi.fn(),
  query: vi.fn((ref, ...clauses) => ({ ref, clauses })),
  where: vi.fn((field, op, val) => ({ field, op, val })),
  orderBy: vi.fn(),
  limit: vi.fn(),
  deleteField: vi.fn(),
  serverTimestamp: vi.fn(() => 'mock-timestamp'),
  writeBatch: vi.fn(() => ({ delete: mockBatchDelete, commit: mockCommit })),
  Timestamp: class { toDate() { return new Date(); } },
}));

vi.mock('../../../lib/firebase', () => ({ db: {} }));
vi.mock('../../../lib/logger', () => ({
  logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn() },
}));

const asMock = (fn: unknown) => fn as ReturnType<typeof vi.fn>;

describe('deleteBeneficiary — 가드 + 캐스케이드', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    asMock(getDocs).mockResolvedValue({ docs: [], empty: true, size: 0 });
  });

  it('활동기록이 남아 있으면 아무것도 지우지 않고 차단한다', async () => {
    // 가드는 전체 건수에서 status:'hidden' 툼스톤 건수를 뺀다 — 여기서는 3건 모두 실제 기록.
    const isHiddenCount = (q: unknown) =>
      !!(q as { clauses?: { val?: string }[] })?.clauses?.some(c => c?.val === 'hidden');
    asMock(getCountFromServer).mockImplementation(async (q: unknown) => ({
      data: () => ({ count: isHiddenCount(q) ? 0 : 3 }),
    }));

    await expect(deleteBeneficiary('b1', 'org1'))
      .rejects.toBeInstanceOf(BeneficiaryDeletionBlockedError);

    // 가드에서 멈췄으므로 어떤 삭제도 커밋되지 않아야 한다
    expect(mockBatchDelete).not.toHaveBeenCalled();
    expect(mockCommit).not.toHaveBeenCalled();
  });

  it('보존 대상이 없으면 종속 참조를 모두 지우고 이용자를 삭제한다', async () => {
    asMock(getCountFromServer).mockResolvedValue({ data: () => ({ count: 0 }) });
    // 각 종속 컬렉션에서 1건씩 발견되도록 한다 (hourHistories 조회는 빈 결과)
    const refDoc = { ref: { id: 'ref-doc' } };
    asMock(getDocs).mockResolvedValue({ docs: [refDoc], empty: false, size: 1 });

    await deleteBeneficiary('b1', 'org1');

    // 종속 컬렉션 3곳 + hourHistories 1건 + 이용자 문서 1건
    const expectedDeletes = CASCADE_BENEFICIARY_REFERENCES.length + 1 + 1;
    expect(mockBatchDelete).toHaveBeenCalledTimes(expectedDeletes);
  });

  it('hourHistories 나열에 orgId 등가 필터를 붙인다 (없으면 rules 가 list 를 거부한다)', async () => {
    asMock(getCountFromServer).mockResolvedValue({ data: () => ({ count: 0 }) });
    asMock(getDocs).mockResolvedValue({ docs: [], empty: true, size: 0 });

    await deleteBeneficiary('b1', 'org1');

    // 마지막 getDocs 호출이 서브컬렉션 나열이다.
    const subColQuery = asMock(getDocs).mock.calls.at(-1)?.[0];
    expect(subColQuery.ref).toEqual({ name: 'beneficiaries/b1/hourHistories' });
    expect(subColQuery.clauses).toContainEqual({ field: 'orgId', op: '==', val: 'org1' });
    expect(where).toHaveBeenCalledWith('orgId', '==', 'org1');
  });

  it('종속 참조 삭제가 실패하면 이용자 문서는 남는다 (재시도 가능)', async () => {
    asMock(getCountFromServer).mockResolvedValue({ data: () => ({ count: 0 }) });
    asMock(getDocs).mockResolvedValue({ docs: [{ ref: { id: 'x' } }], empty: false, size: 1 });
    mockCommit.mockRejectedValueOnce(new Error('write failed'));

    await expect(deleteBeneficiary('b1', 'org1')).rejects.toThrow('write failed');

    // 첫 종속 컬렉션에서 멈췄으므로 커밋은 1회만 시도됐다
    expect(mockCommit).toHaveBeenCalledTimes(1);
  });
});
