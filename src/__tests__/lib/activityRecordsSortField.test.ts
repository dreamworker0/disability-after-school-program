/**
 * activityRecords 실시간 구독의 정렬 필드 회귀 테스트.
 *
 * 예전 쿼리는 `orderBy('date'), orderBy('beneficiaryName')` 이었다. Firestore 는 정렬 필드가
 * **없는 문서를 결과에서 통째로 제외**하므로, beneficiaryName 이 빠진 기록(스키마 도입 전
 * 문서 등)이 실시간 목록에서만 사라진다 — 집계·삭제 가드는 그 문서를 세기 때문에
 * "화면엔 없는데 지워지지도 않는" 상태가 된다.
 * date 는 범위 필터가 이미 그 필드 없는 문서를 배제하므로 orderBy 를 남겨도 손해가 없다.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const mockOnSnapshot = vi.fn();

interface FakeQuery { type: 'query'; args: unknown[] }

vi.mock('firebase/firestore', () => ({
  collection: (_db: unknown, col: string) => ({ type: 'collection', col }),
  doc: vi.fn(),
  getDoc: vi.fn(),
  getDocs: vi.fn(),
  getDocsFromCache: vi.fn(),
  addDoc: vi.fn(),
  updateDoc: vi.fn(),
  deleteDoc: vi.fn(),
  query: (...args: unknown[]): FakeQuery => ({ type: 'query', args }),
  where: (field: string, op: string, value: unknown) => ({ type: 'where', field, op, value }),
  orderBy: (field: string) => ({ type: 'orderBy', field }),
  limit: vi.fn(),
  startAfter: vi.fn(),
  writeBatch: vi.fn(),
  runTransaction: vi.fn(),
  serverTimestamp: () => 'mocked-server-timestamp',
  getCountFromServer: vi.fn(),
  onSnapshot: (...args: unknown[]) => mockOnSnapshot(...args),
  Timestamp: { fromMillis: (ms: number) => ({ type: 'timestamp', ms, toMillis: () => ms }) },
}));

vi.mock('../../lib/firebase', () => ({ db: {} }));
vi.mock('../../lib/logger', () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() },
}));

import { subscribeActivityRecordsByMonth } from '../../lib/firestore/activityRecords';
import { __setMonthDeltaSyncEnabledForTests } from '../../lib/firestore/monthlySync';
import type { ActivityRecord } from '../../types/activityRecord';

type SnapshotCb = (snap: { docs: { id: string; data: () => Record<string, unknown> }[] }) => void;

const recordDoc = (id: string, data: Record<string, unknown>) => ({ id, data: () => data });

describe('subscribeActivityRecordsByMonth — 풀 리스너 정렬 필드', () => {
  let captured: { query: FakeQuery; cb: SnapshotCb } | null = null;

  beforeEach(() => {
    vi.clearAllMocks();
    captured = null;
    // 델타 동기화를 끄면 레거시 풀 리스너 경로(subscribeFullMonthSnapshot)를 탄다.
    __setMonthDeltaSyncEnabledForTests(false);
    mockOnSnapshot.mockImplementation((q: FakeQuery, cb: SnapshotCb) => {
      captured = { query: q, cb };
      return vi.fn();
    });
  });

  afterEach(() => {
    __setMonthDeltaSyncEnabledForTests(true);
  });

  it('beneficiaryName 으로 정렬하지 않는다', () => {
    subscribeActivityRecordsByMonth('org-1', '2026-06', () => {});

    const orderByFields = captured!.query.args
      .filter((a): a is { type: string; field: string } =>
        !!a && typeof a === 'object' && (a as { type?: string }).type === 'orderBy')
      .map(a => a.field);

    expect(orderByFields).toEqual(['date']);
    expect(orderByFields).not.toContain('beneficiaryName');
  });

  it('beneficiaryName 이 없는 기록도 목록에 포함되고, 표시 순서는 유지된다', () => {
    let received: ActivityRecord[] = [];
    subscribeActivityRecordsByMonth('org-1', '2026-06', (records) => { received = records; });

    captured!.cb({
      docs: [
        recordDoc('r-nameless', { orgId: 'org-1', date: '2026-06-10' }),
        recordDoc('r-b', { orgId: 'org-1', date: '2026-06-10', beneficiaryName: '박하늘' }),
        recordDoc('r-a', { orgId: 'org-1', date: '2026-06-10', beneficiaryName: '김바다' }),
        recordDoc('r-earlier', { orgId: 'org-1', date: '2026-06-09', beneficiaryName: '최산' }),
      ],
    });

    expect(received.map(r => r.id)).toContain('r-nameless');
    // date 오름차순 → 같은 날짜 안에서는 이름 오름차순(이름 없는 문서는 '' 이라 맨 앞)
    expect(received.map(r => r.id)).toEqual(['r-earlier', 'r-nameless', 'r-a', 'r-b']);
  });
});
