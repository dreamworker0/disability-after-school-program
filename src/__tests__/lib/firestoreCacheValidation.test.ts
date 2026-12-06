import { describe, it, expect, vi, beforeEach } from 'vitest';
import { localCache } from '../../lib/localCache';

// Firestore 및 react-hot-toast, logger 등 Mocking
const mockGetDocs = vi.fn();
const mockGetDoc = vi.fn();
const mockAddDoc = vi.fn();
const mockUpdateDoc = vi.fn();
const mockDeleteDoc = vi.fn();
const mockQuery = vi.fn();
const mockRunTransaction = vi.fn();
const mockWriteBatch = vi.fn();
const mockOnSnapshot = vi.fn();
const mockGetDocsFromCache = vi.fn();
const mockGetCountFromServer = vi.fn();

vi.mock('firebase/firestore', () => ({
  collection: vi.fn(),
  doc: vi.fn(),
  getDocs: (...args: any[]) => mockGetDocs(...args),
  getDoc: (...args: any[]) => mockGetDoc(...args),
  getDocsFromCache: (...args: any[]) => mockGetDocsFromCache(...args),
  getCountFromServer: (...args: any[]) => mockGetCountFromServer(...args),
  addDoc: (...args: any[]) => mockAddDoc(...args),
  updateDoc: (...args: any[]) => mockUpdateDoc(...args),
  deleteDoc: (...args: any[]) => mockDeleteDoc(...args),
  query: (...args: any[]) => mockQuery(...args),
  where: vi.fn(),
  orderBy: vi.fn(),
  limit: vi.fn(),
  runTransaction: (...args: any[]) => mockRunTransaction(...args),
  writeBatch: (...args: any[]) => mockWriteBatch(...args),
  serverTimestamp: () => 'mocked-server-timestamp',
  deleteField: () => 'mocked-delete-field',
  Timestamp: {
    now: () => ({ toDate: () => new Date() }),
    fromDate: (d: Date) => ({ toDate: () => d }),
  },
  onSnapshot: (...args: any[]) => mockOnSnapshot(...args),
}));

vi.mock('../../lib/firebase', () => ({
  db: {},
}));

vi.mock('../../lib/logger', () => ({
  logger: {
    warn: vi.fn(),
    error: vi.fn(),
  },
}));

// 테스트 대상 임포트
import {
  getBeneficiaries,
  addBeneficiary,
  updateBeneficiary,
  deleteBeneficiary
} from '../../lib/firestore/beneficiaries';

import {
  getActivityRecordsByMonth,
  addActivityRecord,
  subscribeActivityRecordsByMonth
} from '../../lib/firestore/activityRecords';
import { __setMonthDeltaSyncEnabledForTests } from '../../lib/firestore/monthlySync';

describe('Firestore Read Cache & Invalidation Validation (R1)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localCache.clear();
  });

  describe('Beneficiaries Caching & Invalidation', () => {
    it('getBeneficiaries는 첫 호출 시 Firestore를 호출하고 캐싱하며, 두 번째 호출 시 캐시를 반환한다', async () => {
      const mockDocs = [{ id: 'b1', data: () => ({ name: '이용자1', orgId: 'org1' }) }];
      mockGetDocs.mockResolvedValueOnce({ docs: mockDocs });

      // 첫 번째 호출
      const res1 = await getBeneficiaries('org1');
      expect(res1).toHaveLength(1);
      expect(mockGetDocs).toHaveBeenCalledTimes(1);

      // 두 번째 호출 (캐시 작동)
      const res2 = await getBeneficiaries('org1');
      expect(res2).toEqual(res1);
      expect(mockGetDocs).toHaveBeenCalledTimes(1); // 여전히 1회 호출
    });

    it('addBeneficiary 실행 시 관련 캐시가 무효화된다', async () => {
      // 캐시가 빌드되도록 호출
      mockGetDocs.mockResolvedValue({ docs: [] });
      await getBeneficiaries('org1');

      // 무효화 감지할 이벤트 리스너 등록
      const cacheCb = vi.fn();
      localCache.subscribe('beneficiaries_org1', cacheCb);

      mockAddDoc.mockResolvedValue({ id: 'new-b' });
      mockWriteBatch.mockReturnValue({
        set: vi.fn(),
        commit: vi.fn().mockResolvedValue(undefined),
      });

      // 데이터 추가
      await addBeneficiary('org1', {
        name: '새이용자',
        history: [],
      } as any);

      // 캐시 무효화 및 노티피케이션 발생 확인
      expect(cacheCb).toHaveBeenCalledTimes(1);

      // 추가 후 getBeneficiaries를 호출하면 다시 Firestore 호출
      mockGetDocs.mockResolvedValueOnce({ docs: [] });
      await getBeneficiaries('org1');
      expect(mockGetDocs).toHaveBeenCalledTimes(2);
    });

    it('updateBeneficiary 및 deleteBeneficiary 실행 시 캐시가 무효화된다', async () => {
      // 캐시 빌드
      mockGetDocs.mockResolvedValue({ docs: [] });
      await getBeneficiaries('org1');

      // 리스너 등록
      const cacheCb = vi.fn();
      localCache.subscribe('beneficiaries_', cacheCb);

      // updateBeneficiary 호출
      await updateBeneficiary('b1', { name: '이름변경' } as any);
      expect(cacheCb).toHaveBeenCalledTimes(1);

      // deleteBeneficiary 호출:
      //   ① 삭제 가드가 activityRecords 건수를 집계(0건 → 통과)
      //   ② 종속 참조(활동계획·월별활동·반별매칭) 조회 후 삭제
      //   ③ hourHistories 서브컬렉션 + 이용자 문서 삭제
      mockGetCountFromServer.mockResolvedValue({ data: () => ({ count: 0 }) });
      mockGetDocs.mockResolvedValue({ docs: [], empty: true });
      mockWriteBatch.mockReturnValue({
        delete: vi.fn(),
        commit: vi.fn().mockResolvedValue(undefined),
      });

      await deleteBeneficiary('b1', 'org1');
      expect(cacheCb).toHaveBeenCalledTimes(2);
    });
  });

  describe('ActivityRecords Caching & Invalidation', () => {
    it('getActivityRecordsByMonth는 opts.fromCache=true일 때 getDocsFromCache를 사용하며 localCache를 무시한다', async () => {
      mockGetDocsFromCache.mockResolvedValue({ docs: [] });

      await getActivityRecordsByMonth('org1', '2026-06', { fromCache: true });

      expect(mockGetDocsFromCache).toHaveBeenCalledTimes(1);
      expect(mockGetDocs).not.toHaveBeenCalled();
    });

    it('getActivityRecordsByMonth는 기본적으로 캐싱하며, CUD 발생 시 무효화된다', async () => {
      mockGetDocs.mockResolvedValue({ docs: [] });

      // 첫 호출
      await getActivityRecordsByMonth('org1', '2026-06');
      expect(mockGetDocs).toHaveBeenCalledTimes(1);

      // 두 번째 호출
      await getActivityRecordsByMonth('org1', '2026-06');
      expect(mockGetDocs).toHaveBeenCalledTimes(1); // 캐시 hit

      // addActivityRecord 실행 시 무효화 발생
      mockAddDoc.mockResolvedValue({ id: 'rec-1' });
      await addActivityRecord('org1', 'user1', { date: '2026-06-12' } as any);

      // 무효화 후 재조회 시 Firestore 호출
      await getActivityRecordsByMonth('org1', '2026-06');
      expect(mockGetDocs).toHaveBeenCalledTimes(2);
    });

    it('subscribeActivityRecordsByMonth는 델타 킬 스위치가 꺼지면 레거시 풀 리스너를 쓰고, 통지 시 localCache를 무효화한다', async () => {
      // 하이브리드(델타) 리스너는 별도 테스트(activityRecordsHybridSubscribe.test.ts)에서 검증한다.
      // 여기서는 킬 스위치를 꺼서 레거시 폴백 경로의 캐시 무효화 시맨틱을 고정한다.
      __setMonthDeltaSyncEnabledForTests(false);
      try {
        let snapshotCallback: ((snap: any) => void) | null = null;
        mockOnSnapshot.mockImplementation((q, cb) => {
          snapshotCallback = cb;
          return vi.fn(); // unsubscribe mock
        });

        // 실시간 구독 활성화
        const onUpdate = vi.fn();
        subscribeActivityRecordsByMonth('org1', '2026-06', onUpdate);

        // 캐시 채우기
        mockGetDocs.mockResolvedValue({ docs: [] });
        await getActivityRecordsByMonth('org1', '2026-06');

        // 두 번째 호출 (캐시 hit)
        await getActivityRecordsByMonth('org1', '2026-06');
        expect(mockGetDocs).toHaveBeenCalledTimes(1);

        // 실시간 데이터 변경 발생 시뮬레이션
        if (snapshotCallback) {
          (snapshotCallback as any)({
            docs: [
              { id: 'rec-1', data: () => ({ orgId: 'org1', date: '2026-06-12', beneficiaryName: '이용자1' }) }
            ]
          });
        }

        // onUpdate 콜백이 호출되었는지 확인
        expect(onUpdate).toHaveBeenCalledTimes(1);

        // 변경 후 getActivityRecordsByMonth 호출 시 캐시가 지워져서 Firestore 호출이 다시 발생해야 함
        await getActivityRecordsByMonth('org1', '2026-06');
        expect(mockGetDocs).toHaveBeenCalledTimes(2);
      } finally {
        __setMonthDeltaSyncEnabledForTests(true);
      }
    });
  });
});
