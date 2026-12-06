import { describe, it, expect, vi, beforeEach } from 'vitest';
import { getCountFromServer, getDocs } from 'firebase/firestore';
import {
  assertBeneficiaryDeletable,
  BeneficiaryDeletionBlockedError,
  BeneficiaryDeletionCheckFailedError,
} from '../../../lib/firestore/beneficiaryDeletionGuard';
import {
  BENEFICIARY_REFERENCES,
  BLOCKING_BENEFICIARY_REFERENCES,
  CASCADE_BENEFICIARY_REFERENCES,
} from '../../../lib/firestore/beneficiaryReferences';

vi.mock('firebase/firestore', () => ({
  collection: vi.fn((_db, name) => ({ name })),
  query: vi.fn((ref, ...clauses) => ({ ref, clauses })),
  where: vi.fn((field, op, val) => ({ field, op, val })),
  limit: vi.fn(() => 'mock-limit'),
  getCountFromServer: vi.fn(),
  getDocs: vi.fn(),
}));

vi.mock('../../../lib/firebase', () => ({ db: {} }));
vi.mock('../../../lib/logger', () => ({
  logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn() },
}));

const asMock = (fn: unknown) => fn as ReturnType<typeof vi.fn>;

/** query mock 의 clauses 에 status=='hidden' 절이 붙었는지 = '제외 대상 세기' 쿼리인가 */
const isIgnoredQuery = (q: unknown) =>
  !!(q as { clauses?: { field?: string; val?: string }[] })?.clauses?.some(
    c => c?.field === 'status' && c?.val === 'hidden',
  );

/** 전체 건수 / 제외(hidden) 건수를 각각 돌려주는 집계 mock */
const mockCounts = (total: number, hidden: number) => {
  asMock(getCountFromServer).mockImplementation(async (q: unknown) => ({
    data: () => ({ count: isIgnoredQuery(q) ? hidden : total }),
  }));
};

/** 집계가 막힌 환경의 폴백 경로용 문서 mock (status 값 목록) */
const mockDocs = (statuses: (string | undefined)[]) => {
  asMock(getDocs).mockResolvedValue({
    size: statuses.length,
    docs: statuses.map(s => ({ get: (f: string) => (f === 'status' ? s : undefined) })),
  });
};

describe('beneficiaryReferences — 참조 목록', () => {
  it('block/cascade 분류가 전체 목록을 빠짐없이 덮는다', () => {
    expect(BLOCKING_BENEFICIARY_REFERENCES.length + CASCADE_BENEFICIARY_REFERENCES.length)
      .toBe(BENEFICIARY_REFERENCES.length);
  });

  it('활동기록은 보존 대상이므로 삭제를 차단한다', () => {
    const records = BENEFICIARY_REFERENCES.find(r => r.collection === 'activityRecords');
    expect(records?.policy).toBe('block');
  });

  it('컬렉션마다 다른 기관 격리 필드명을 정확히 담고 있다', () => {
    // classMatchings 만 organizationId, 나머지는 orgId
    expect(BENEFICIARY_REFERENCES.find(r => r.collection === 'classMatchings')?.orgField)
      .toBe('organizationId');
    expect(BENEFICIARY_REFERENCES.find(r => r.collection === 'activityRecords')?.orgField)
      .toBe('orgId');
  });

  it('활동기록의 status:hidden 툼스톤은 차단 판단에서 제외하도록 표시돼 있다', () => {
    expect(BENEFICIARY_REFERENCES.find(r => r.collection === 'activityRecords')?.ignoreWhen)
      .toEqual({ field: 'status', value: 'hidden' });
  });
});

describe('assertBeneficiaryDeletable', () => {
  beforeEach(() => vi.clearAllMocks());

  it('참조가 없으면 통과한다', async () => {
    mockCounts(0, 0);
    await expect(assertBeneficiaryDeletable('org1', 'b1')).resolves.toBeUndefined();
  });

  it('참조가 0건이면 제외 건수를 세는 추가 쿼리를 하지 않는다', async () => {
    mockCounts(0, 0);

    await expect(assertBeneficiaryDeletable('org1', 'b1')).resolves.toBeUndefined();
    expect(asMock(getCountFromServer)).toHaveBeenCalledTimes(1);
  });

  it('활동기록이 있으면 차단하고 건수를 알려준다', async () => {
    mockCounts(7, 0);

    await expect(assertBeneficiaryDeletable('org1', 'b1'))
      .rejects.toBeInstanceOf(BeneficiaryDeletionBlockedError);

    try {
      await assertBeneficiaryDeletable('org1', 'b1');
    } catch (err) {
      const blocked = err as BeneficiaryDeletionBlockedError;
      expect(blocked.blocks).toEqual([
        expect.objectContaining({ collection: 'activityRecords', count: 7 }),
      ]);
    }
  });

  it('집계 쿼리가 막히면 문서 확인으로 폴백해 차단한다', async () => {
    asMock(getCountFromServer).mockRejectedValue(new Error('aggregation unsupported'));
    mockDocs(['completed']);

    await expect(assertBeneficiaryDeletable('org1', 'b1'))
      .rejects.toBeInstanceOf(BeneficiaryDeletionBlockedError);
  });

  it('확인 자체가 실패하면 통과시키지 않는다 (fail-closed)', async () => {
    asMock(getCountFromServer).mockRejectedValue(new Error('aggregation unsupported'));
    asMock(getDocs).mockRejectedValue(new Error('permission-denied'));

    await expect(assertBeneficiaryDeletable('org1', 'b1'))
      .rejects.toBeInstanceOf(BeneficiaryDeletionCheckFailedError);
  });
});

/**
 * 화면에서 빈 슬롯을 지우면 status:'hidden' 인 빈 활동기록이 서버에 생긴다(툼스톤).
 * 이걸 보존 대상으로 세면 기록을 한 줄도 쓴 적 없는 이용자가 영구히 삭제 불가가 된다.
 */
describe('assertBeneficiaryDeletable — 빈 툼스톤은 보존 대상이 아니다', () => {
  beforeEach(() => vi.clearAllMocks());

  it('활동기록이 status:hidden 툼스톤뿐이면 삭제를 막지 않는다', async () => {
    mockCounts(3, 3);
    await expect(assertBeneficiaryDeletable('org1', 'b1')).resolves.toBeUndefined();
  });

  it('실제 기록이 섞여 있으면 hidden 을 뺀 건수로 막는다', async () => {
    mockCounts(5, 3);

    await expect(assertBeneficiaryDeletable('org1', 'b1')).rejects.toSatisfy(
      (err: unknown) =>
        err instanceof BeneficiaryDeletionBlockedError &&
        err.blocks.length === 1 &&
        err.blocks[0].collection === 'activityRecords' &&
        err.blocks[0].count === 2,
    );
  });

  it('집계가 막힌 환경에서도 문서를 훑어 hidden 만 있으면 통과시킨다', async () => {
    asMock(getCountFromServer).mockRejectedValue(new Error('aggregation disabled'));
    mockDocs(['hidden', 'hidden']);

    await expect(assertBeneficiaryDeletable('org1', 'b1')).resolves.toBeUndefined();
  });

  it('집계가 막힌 환경에서 실제 기록을 찾으면 막는다', async () => {
    asMock(getCountFromServer).mockRejectedValue(new Error('aggregation disabled'));
    mockDocs(['hidden', 'completed', 'hidden']);

    await expect(assertBeneficiaryDeletable('org1', 'b1'))
      .rejects.toBeInstanceOf(BeneficiaryDeletionBlockedError);
  });

  it('status 가 없는 레거시 기록은 실제 데이터로 센다 (fail-closed)', async () => {
    asMock(getCountFromServer).mockRejectedValue(new Error('aggregation disabled'));
    mockDocs([undefined, 'hidden']);

    await expect(assertBeneficiaryDeletable('org1', 'b1'))
      .rejects.toBeInstanceOf(BeneficiaryDeletionBlockedError);
  });

  it('폴백 상한을 채우고도 실제 기록을 못 찾으면 통과시키지 않고 던진다', async () => {
    asMock(getCountFromServer).mockRejectedValue(new Error('aggregation disabled'));
    mockDocs(Array.from({ length: 100 }, () => 'hidden'));

    await expect(assertBeneficiaryDeletable('org1', 'b1'))
      .rejects.toBeInstanceOf(BeneficiaryDeletionCheckFailedError);
  });
});
