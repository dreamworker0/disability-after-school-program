/**
 * upsertBeneficiaryMonthlyActivity — 쓰기 후 파생 상태 무효화
 *
 * 월별 조직 데이터의 SWR 스냅샷에는 방금 덮어쓴 이전 값이 남는다. 비우지 않으면
 * 활동계획·활동기록 화면 재진입 시 최대 30분간 옛 계획틀 지정이 먼저 그려진다.
 * 무효화는 화면이 아니라 저장 계층의 책임이다 — 화면마다 흩어 두면 다른 저장
 * 경로가 반드시 우회한다.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockSetDoc = vi.fn();
vi.mock('firebase/firestore', () => ({
  collection: vi.fn((_db, name) => ({ name })),
  doc: vi.fn((_db, col, id) => ({ col, id })),
  getDocs: vi.fn(),
  setDoc: (...a: unknown[]) => mockSetDoc(...a),
  query: vi.fn(),
  where: vi.fn(),
  serverTimestamp: vi.fn(() => 'ts'),
  deleteField: vi.fn(),
  Timestamp: class { toDate() { return new Date(); } },
}));
vi.mock('../../../lib/firebase', () => ({ db: {} }));
vi.mock('../../../lib/logger', () => ({ logger: { error: vi.fn(), warn: vi.fn() } }));

import { upsertBeneficiaryMonthlyActivity } from '../../../lib/firestore/beneficiaryMonthlyActivities';
import {
  peekMonthlyOrgData,
  storeSnapshot,
  clearMonthlyOrgDataSnapshots,
} from '../../../lib/firestore/monthlyOrgDataSnapshot';

const ORG = 'org1';
const YM = '2026-08';

describe('upsertBeneficiaryMonthlyActivity — 스냅샷 무효화', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockSetDoc.mockResolvedValue(undefined);
    clearMonthlyOrgDataSnapshots();
  });

  it('저장하면 그 달의 스냅샷이 비워진다 (옛 계획틀 지정이 다시 그려지지 않는다)', async () => {
    storeSnapshot(ORG, YM, { monthlyActivities: true }, {
      monthlyActivities: [{ id: 'a1', beneficiaryId: 'b1', orgId: ORG, yearMonth: YM, cityHoursEnabled: false, updatedAt: '' }],
    });
    expect(peekMonthlyOrgData(ORG, YM, { monthlyActivities: true })).not.toBeNull();

    await upsertBeneficiaryMonthlyActivity(ORG, 'b1', YM, { dailyPlanTemplateId: 'tmpl-1' });

    expect(peekMonthlyOrgData(ORG, YM, { monthlyActivities: true })).toBeNull();
  });

  it('다른 달·다른 기관의 스냅샷은 건드리지 않는다', async () => {
    storeSnapshot(ORG, '2026-07', { monthlyActivities: true }, { monthlyActivities: [] });
    storeSnapshot('org2', YM, { monthlyActivities: true }, { monthlyActivities: [] });

    await upsertBeneficiaryMonthlyActivity(ORG, 'b1', YM, { dailyPlanTemplateId: 'tmpl-1' });

    expect(peekMonthlyOrgData(ORG, '2026-07', { monthlyActivities: true })).not.toBeNull();
    expect(peekMonthlyOrgData('org2', YM, { monthlyActivities: true })).not.toBeNull();
  });

  it('쓰기가 실패하면 스냅샷을 비우지 않는다 (서버 상태가 안 바뀌었으므로)', async () => {
    storeSnapshot(ORG, YM, { monthlyActivities: true }, { monthlyActivities: [] });
    mockSetDoc.mockRejectedValueOnce(new Error('write failed'));

    await expect(
      upsertBeneficiaryMonthlyActivity(ORG, 'b1', YM, { dailyPlanTemplateId: 'tmpl-1' }),
    ).rejects.toThrow('write failed');

    expect(peekMonthlyOrgData(ORG, YM, { monthlyActivities: true })).not.toBeNull();
  });
});
