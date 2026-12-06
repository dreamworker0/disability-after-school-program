import { describe, it, expect, vi, beforeEach } from 'vitest';
import { getDocs, orderBy } from 'firebase/firestore';
import { getBeneficiaries } from '../../../lib/firestore/beneficiaries';
import { localCache } from '../../../lib/localCache';

vi.mock('firebase/firestore', () => ({
  collection: vi.fn((_db, name) => ({ name })),
  doc: vi.fn(),
  getDoc: vi.fn(),
  getDocs: vi.fn(),
  getCountFromServer: vi.fn(),
  addDoc: vi.fn(),
  updateDoc: vi.fn(),
  query: vi.fn((ref, ...clauses) => ({ ref, clauses })),
  where: vi.fn((field, op, val) => ({ field, op, val })),
  orderBy: vi.fn((field) => ({ orderByField: field })),
  limit: vi.fn(),
  deleteField: vi.fn(),
  serverTimestamp: vi.fn(() => 'mock-timestamp'),
  writeBatch: vi.fn(() => ({ delete: vi.fn(), commit: vi.fn().mockResolvedValue(undefined) })),
  Timestamp: class { toDate() { return new Date(); } },
}));

vi.mock('../../../lib/firebase', () => ({ db: {} }));
vi.mock('../../../lib/logger', () => ({
  logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn() },
}));

const asMock = (fn: unknown) => fn as ReturnType<typeof vi.fn>;

const benDoc = (id: string, data: Record<string, unknown>) => ({
  id,
  data: () => ({ orgId: 'org1', ...data }),
});

describe('getBeneficiaries — 정렬 필드로 문서가 누락되지 않아야 한다', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localCache.invalidatePrefix('beneficiaries_');
  });

  it('orderBy 를 쿼리에 걸지 않는다 (정렬 필드 없는 문서가 통째로 제외되는 것을 방지)', async () => {
    asMock(getDocs).mockResolvedValue({ docs: [] });

    await getBeneficiaries('org1');

    // Firestore 는 orderBy 필드가 없는 문서를 결과에서 제외한다.
    // 이름이 빠진 이용자가 사라지면 화면에 문서 ID 가 노출되고,
    // 삭제 가드가 멀쩡한 이용자를 "없음"으로 오판한다.
    expect(orderBy).not.toHaveBeenCalled();
  });

  it('name 필드가 없는 문서도 결과에 포함된다', async () => {
    asMock(getDocs).mockResolvedValue({
      docs: [
        benDoc('b1', { name: '홍길동' }),
        benDoc('b2', {}), // name 없음 — 스키마 폴백이 적용된다
      ],
    });

    const result = await getBeneficiaries('org1');

    expect(result.map(b => b.id).sort()).toEqual(['b1', 'b2']);
  });

  it('이름 기준 오름차순으로 정렬해 반환한다', async () => {
    asMock(getDocs).mockResolvedValue({
      docs: [
        benDoc('b1', { name: '홍길동' }),
        benDoc('b2', { name: '김철수' }),
        benDoc('b3', { name: '박영희' }),
      ],
    });

    const result = await getBeneficiaries('org1');

    expect(result.map(b => b.name)).toEqual(['김철수', '박영희', '홍길동']);
  });
});
