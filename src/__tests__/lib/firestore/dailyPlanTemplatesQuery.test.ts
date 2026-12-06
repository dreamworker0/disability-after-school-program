import { describe, it, expect, vi, beforeEach } from 'vitest';
import { getDocs, orderBy } from 'firebase/firestore';
import { getDailyPlanTemplates } from '../../../lib/firestore/dailyPlanTemplates';
import { localCache } from '../../../lib/localCache';

vi.mock('firebase/firestore', () => ({
  collection: vi.fn((_db, ...path) => ({ path: path.join('/') })),
  doc: vi.fn(),
  getDocs: vi.fn(),
  addDoc: vi.fn(),
  updateDoc: vi.fn(),
  deleteDoc: vi.fn(),
  deleteField: vi.fn(),
  query: vi.fn((ref, ...clauses) => ({ ref, clauses })),
  orderBy: vi.fn((field) => ({ orderByField: field })),
  where: vi.fn(),
  serverTimestamp: vi.fn(() => 'mock-timestamp'),
  writeBatch: vi.fn(() => ({ update: vi.fn(), commit: vi.fn().mockResolvedValue(undefined) })),
  Timestamp: class { toDate() { return new Date(); } },
}));

vi.mock('../../../lib/firebase', () => ({ db: {} }));
vi.mock('../../../lib/logger', () => ({
  logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn() },
}));

const asMock = (fn: unknown) => fn as ReturnType<typeof vi.fn>;

const tmplDoc = (id: string, data: Record<string, unknown>) => ({ id, data: () => data });

describe('getDailyPlanTemplates — 정렬 필드로 계획틀이 누락되지 않아야 한다', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localCache.invalidatePrefix('dailyPlanTemplates_');
  });

  it('orderBy 를 쿼리에 걸지 않는다', async () => {
    asMock(getDocs).mockResolvedValue({ docs: [] });

    await getDailyPlanTemplates('org1');

    // Firestore 는 orderBy 필드가 없는 문서를 결과에서 통째로 제외한다.
    // createdAt 이 빠진 계획틀이 사라지면, 그 계획틀을 가리키는
    // beneficiaryMonthlyActivities.dailyPlanTemplateId 가 화면에도 안 뜨고 삭제도 안 되는
    // 참조로 남는다.
    expect(orderBy).not.toHaveBeenCalled();
  });

  it('createdAt 이 없는 계획틀도 결과에 포함된다', async () => {
    asMock(getDocs).mockResolvedValue({
      docs: [
        tmplDoc('t-no-created', { label: '이름만 있는 계획틀', slots: [] }),
        tmplDoc('t-normal', { label: '정상', slots: [], createdAt: '2026-01-02T00:00:00.000Z' }),
      ],
    });

    const result = await getDailyPlanTemplates('org1');

    expect(result.map(t => t.id)).toContain('t-no-created');
    expect(result).toHaveLength(2);
  });

  it('생성순으로 정렬하고, createdAt 이 없는 문서는 뒤로 보낸다', async () => {
    asMock(getDocs).mockResolvedValue({
      docs: [
        tmplDoc('c', { label: 'C', slots: [], createdAt: '2026-03-01T00:00:00.000Z' }),
        tmplDoc('missing', { label: '없음', slots: [] }),
        tmplDoc('a', { label: 'A', slots: [], createdAt: '2026-01-01T00:00:00.000Z' }),
        tmplDoc('b', { label: 'B', slots: [], createdAt: '2026-02-01T00:00:00.000Z' }),
      ],
    });

    const result = await getDailyPlanTemplates('org1');

    expect(result.map(t => t.id)).toEqual(['a', 'b', 'c', 'missing']);
  });
});
