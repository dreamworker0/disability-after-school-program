import { describe, it, expect, vi, beforeEach } from 'vitest';
import { bulkAbsenceDocId, bulkCreateAbsenceRecords, deleteBulkAbsenceRecords, planBulkAbsenceRevert } from '../../../lib/firestore/bulkAbsence';
import { getDocs } from 'firebase/firestore';

// --- Mock Firestore Functions ---
const mockCommit = vi.fn().mockResolvedValue(undefined);
const mockSet = vi.fn();
const mockDelete = vi.fn();

vi.mock('firebase/firestore', () => ({
  collection: vi.fn(() => 'mock-collection-ref'),
  doc: vi.fn((_db, _col, id) => ({ id: id || 'mock-doc-id' })),
  getDocs: vi.fn(),
  writeBatch: vi.fn(() => ({
    set: mockSet,
    delete: mockDelete,
    commit: mockCommit,
  })),
  query: vi.fn(() => 'mock-query-ref'),
  where: vi.fn((field, op, val) => ({ field, op, val })),
  orderBy: vi.fn((field, dir) => ({ field, dir })),
  serverTimestamp: vi.fn(() => 'mock-timestamp'),
}));

// --- Mock Firebase DB ---
vi.mock('../../../lib/firebase', () => ({
  db: {},
}));

describe('bulkAbsence', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('bulkCreateAbsenceRecords', () => {
    it('기간 내 평일에 결석 레코드를 일괄 생성한다 (주말, 공휴일 제외)', async () => {
      // getDocs mock: 기존 레코드 없음
      (getDocs as ReturnType<typeof vi.fn>).mockResolvedValue({
        docs: [],
      });

      const params = {
        beneficiaryId: 'user-1',
        beneficiaryName: '테스트 유저',
        startDate: '2024-01-01', // 월요일
        endDate: '2024-01-07',   // 일요일
        reason: '개인사정',
        templateSlots: ['1교시', '2교시'],
        holidays: { '2024-01-01': '신정' }, // 월요일은 공휴일
      };

      const result = await bulkCreateAbsenceRecords('org-1', 'admin-1', params);

      // 대상일 산출 로직 검증:
      // 01(월-공휴일), 02(화), 03(수), 04(목), 05(금), 06(토-주말), 07(일-주말)
      // 따라서 생성 대상은 02, 03, 04, 05 총 4일
      expect(result.createdDates).toEqual(['2024-01-02', '2024-01-03', '2024-01-04', '2024-01-05']);
      expect(result.skippedDates).toEqual([]);

      // 각 날짜당 templateSlots (2개) + '기타' 슬롯 (1개) = 3개 레코드 생성
      // 4일 * 3 = 12개의 set 호출이 일어나야 함
      expect(mockSet).toHaveBeenCalledTimes(12);

      // writeBatch commit 호출 확인
      expect(mockCommit).toHaveBeenCalledTimes(1);
    });

    it('주말 포함 설정이면 주말에도 결석 레코드를 생성한다', async () => {
      (getDocs as ReturnType<typeof vi.fn>).mockResolvedValue({ docs: [] });

      const params = {
        beneficiaryId: 'user-1',
        beneficiaryName: '테스트 유저',
        startDate: '2024-01-05', // 금요일
        endDate: '2024-01-08',   // 월요일
        reason: '여행',
        templateSlots: ['오전'],
        holidays: {},
        scheduleSettings: [
          { id: 's1', effectiveFrom: '2024-01', excludeWeekends: false, excludeHolidays: false },
        ],
      };

      const result = await bulkCreateAbsenceRecords('org-1', 'admin-1', params);

      // 05(금), 06(토), 07(일), 08(월) 전부 대상
      expect(result.createdDates).toEqual(['2024-01-05', '2024-01-06', '2024-01-07', '2024-01-08']);
    });

    it('이미 레코드(completed, pending_review, absent)가 있는 날은 건너뛴다', async () => {
      // 01-03(수)에 기존 레코드가 있다고 가정
      (getDocs as ReturnType<typeof vi.fn>).mockResolvedValue({
        docs: [
          { data: () => ({ date: '2024-01-03', status: 'completed' }) }
        ],
      });

      const params = {
        beneficiaryId: 'user-1',
        beneficiaryName: '테스트 유저',
        startDate: '2024-01-01',
        endDate: '2024-01-05',
        reason: '입원',
        templateSlots: ['오전'],
        holidays: {},
      };

      const result = await bulkCreateAbsenceRecords('org-1', 'admin-1', params);

      // 01, 02, 04, 05는 생성, 03은 스킵
      expect(result.createdDates).toEqual(['2024-01-01', '2024-01-02', '2024-01-04', '2024-01-05']);
      expect(result.skippedDates).toEqual(['2024-01-03']);

      // 4일 * (templateSlots 1개 + 기타 1개) = 8개
      expect(mockSet).toHaveBeenCalledTimes(8);
      expect(mockCommit).toHaveBeenCalledTimes(1);
    });

    it('배치 제한(450개)을 초과하면 여러 번 커밋한다', async () => {
      (getDocs as ReturnType<typeof vi.fn>).mockResolvedValue({ docs: [] });

      // 템플릿 슬롯을 엄청 많이 줘서 opCount가 금방 차게 만듦
      const manySlots = Array.from({ length: 150 }, (_, i) => `Slot${i}`); // 하루에 150 + 1 = 151개 op
      const params = {
        beneficiaryId: 'user-1',
        beneficiaryName: '테스트 유저',
        startDate: '2024-01-01',
        endDate: '2024-01-05', // 평일 5일
        reason: '사유',
        templateSlots: manySlots,
        holidays: {},
      };

      // 총 레코드: 5일 * 151 = 755개
      // MAX_OPS가 450이므로 450개에서 1번 커밋, 나머지 305개에서 1번 커밋 -> 총 2번 커밋
      const result = await bulkCreateAbsenceRecords('org-1', 'admin-1', params);
      
      expect(result.createdDates).toHaveLength(5);
      expect(mockSet).toHaveBeenCalledTimes(755);
      expect(mockCommit).toHaveBeenCalledTimes(2);
    });

    it('일괄 등록 표식(bulkAbsenceBatchId)을 붙이고, 이용인·날짜·칸 고정 ID 로 쓴다 (동시 저장 중복 방지)', async () => {
      (getDocs as ReturnType<typeof vi.fn>).mockResolvedValue({ docs: [] });

      const result = await bulkCreateAbsenceRecords('org-1', 'admin-1', {
        beneficiaryId: 'user-1',
        beneficiaryName: '테스트 유저',
        startDate: '2024-01-02',
        endDate: '2024-01-02',
        reason: '여행',
        templateSlots: ['오전', '오후/송영'],
        holidays: {},
      });

      expect(result.batchId).toBeTruthy();
      const ids = mockSet.mock.calls.map(call => call[0].id);
      expect(ids).toEqual([
        bulkAbsenceDocId('user-1', '2024-01-02', '오전'),
        bulkAbsenceDocId('user-1', '2024-01-02', '오후/송영'),
        bulkAbsenceDocId('user-1', '2024-01-02', '__absent__'),
      ]);
      // 문서 ID 에 '/' 가 들어가면 경로가 깨진다
      ids.forEach(id => expect(id).not.toContain('/'));
      mockSet.mock.calls.forEach(call => expect(call[1].bulkAbsenceBatchId).toBe(result.batchId));

      // 같은 입력이면 같은 ID — 두 번 저장해도 같은 문서를 덮어쓴다
      expect(bulkAbsenceDocId('user-1', '2024-01-02', '오전')).toBe(ids[0]);
    });

    it('Firestore 오류 발생 시 예외를 던진다', async () => {
      // getDocs에서 강제 에러 발생 (트랜잭션/네트워크 에러 모의)
      (getDocs as ReturnType<typeof vi.fn>).mockRejectedValue(new Error('Firebase Error'));

      const params = {
        beneficiaryId: 'u1',
        beneficiaryName: 'u1',
        startDate: '2024-01-01',
        endDate: '2024-01-02',
        reason: '에러테스트',
        templateSlots: ['1'],
        holidays: {},
      };

      await expect(bulkCreateAbsenceRecords('org-1', 'u1', params)).rejects.toThrow('Firebase Error');
      expect(mockSet).not.toHaveBeenCalled();
    });
  });

  describe('planBulkAbsenceRevert / deleteBulkAbsenceRecords', () => {
    it('일괄 등록 표식이 있는 hidden/absent 만 지울 대상으로 고르고, 표식 없는 결석·숨김은 남긴다', async () => {
      (getDocs as ReturnType<typeof vi.fn>).mockResolvedValue({
        docs: [
          { id: 'bulk-hidden', data: () => ({ status: 'hidden', bulkAbsenceBatchId: 'b1' }) },
          { id: 'bulk-absent', data: () => ({ status: 'absent', bulkAbsenceBatchId: 'b1' }) },
          { id: 'manual-absent', data: () => ({ status: 'absent' }) },            // 직원이 개별 입력한 결석
          { id: 'hidden-plan-slot', data: () => ({ status: 'hidden' }) },         // 관리자가 숨긴 계획 칸
          { id: 'bulk-then-completed', data: () => ({ status: 'completed', bulkAbsenceBatchId: 'b1' }) }, // 출석으로 바꿔 쓴 기록
          { id: 'real-record', data: () => ({ status: 'completed' }) },
        ],
      });

      const plan = await planBulkAbsenceRevert('org-1', 'user-1', ['2024-01-01']);

      expect(plan.deleteIds).toEqual(['bulk-hidden', 'bulk-absent']);
      expect(plan.keptUnmarkedCount).toBe(2);
      expect(mockDelete).not.toHaveBeenCalled(); // 계획 단계에서는 지우지 않는다
    });

    it('날짜가 없으면 조회하지 않는다', async () => {
      const plan = await planBulkAbsenceRevert('org-1', 'user-1', []);
      expect(plan).toEqual({ deleteIds: [], keptUnmarkedCount: 0 });
      expect(getDocs).not.toHaveBeenCalled();
    });

    it('고른 문서만 지우고, MAX_OPS 를 넘으면 나눠 커밋한다', async () => {
      const ids = Array.from({ length: 500 }, (_, i) => `doc_${i}`);
      const deletedCount = await deleteBulkAbsenceRecords(ids);

      expect(deletedCount).toBe(500);
      expect(mockDelete).toHaveBeenCalledTimes(500);
      expect(mockDelete.mock.calls[0][0].id).toBe('doc_0');
      expect(mockCommit).toHaveBeenCalledTimes(2); // 450, 50
    });

    it('지울 문서가 없으면 커밋하지 않는다', async () => {
      expect(await deleteBulkAbsenceRecords([])).toBe(0);
      expect(mockCommit).not.toHaveBeenCalled();
    });

    it('Firestore 조회 에러 시 예외를 던진다', async () => {
      (getDocs as ReturnType<typeof vi.fn>).mockRejectedValue(new Error('Network Error'));

      await expect(planBulkAbsenceRevert('org-1', 'u1', ['2024-01-01']))
        .rejects.toThrow('Network Error');
    });
  });
});
