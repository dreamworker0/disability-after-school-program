import { describe, it, expect, vi, beforeEach } from 'vitest';

// Firestore Mock 설정
const mockCollection = vi.fn();
const mockDoc = vi.fn();
const mockGetDocs = vi.fn();
const mockGetDoc = vi.fn();
const mockAddDoc = vi.fn();
const mockUpdateDoc = vi.fn();
const mockQuery = vi.fn();
const mockWhere = vi.fn();
const mockOrderBy = vi.fn();
const mockLimit = vi.fn();
const mockTxGet = vi.fn();
const mockTxUpdate = vi.fn();
const mockRunTransaction = vi.fn(async (_db: any, fn: any) => fn({ get: mockTxGet, update: mockTxUpdate }));
const mockBatchSet = vi.fn();
const mockBatchDelete = vi.fn();
const mockBatchCommit = vi.fn().mockResolvedValue(undefined);
const mockWriteBatch = vi.fn(() => ({ set: mockBatchSet, delete: mockBatchDelete, commit: mockBatchCommit }));

vi.mock('firebase/firestore', () => ({
    collection: (...args: any[]) => mockCollection(...args),
    doc: (...args: any[]) => mockDoc(...args),
    getDocs: (...args: any[]) => mockGetDocs(...args),
    getDoc: (...args: any[]) => mockGetDoc(...args),
    addDoc: (...args: any[]) => mockAddDoc(...args),
    updateDoc: (...args: any[]) => mockUpdateDoc(...args),
    deleteDoc: vi.fn(),
    query: (...args: any[]) => mockQuery(...args),
    where: (...args: any[]) => mockWhere(...args),
    orderBy: (...args: any[]) => mockOrderBy(...args),
    limit: (...args: any[]) => mockLimit(...args),
    runTransaction: (db: any, fn: any) => mockRunTransaction(db, fn),
    writeBatch: () => mockWriteBatch(),
    serverTimestamp: () => 'mocked-server-timestamp',
    Timestamp: {
        now: () => ({ toDate: () => new Date() }),
        fromDate: (d: Date) => ({ toDate: () => d }),
    },
    onSnapshot: vi.fn(),
    getCountFromServer: vi.fn().mockResolvedValue({ data: () => ({ count: 10 }) }),
}));

vi.mock('../../lib/firebase', () => ({
    db: {},
}));

const mockToastError = vi.fn();
vi.mock('../../lib/toast', () => ({
    toast: { error: (...args: any[]) => mockToastError(...args) }
}));

const mockLoggerError = vi.fn();
vi.mock('../../lib/logger', () => ({
    logger: {
        error: (...args: any[]) => mockLoggerError(...args)
    }
}));

// 테스트 대상 임포트
import {
    addActivityRecord,
    updateActivityRecord,
    getActivityRecordsByBeneficiariesAndDate,
    confirmActivityRecord,
    ActivityRecordConflictError,
    uploadActivityRecordsBatch
} from '../../lib/firestore/activityRecords';
import { localCache } from '../../lib/localCache';
import type { ActivityRecordFormData } from '../../types/activityRecord';

describe('activityRecords lib', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    describe('addActivityRecord', () => {
        it('Zod 검증을 통과하는 올바른 데이터면 addDoc을 호출한다', async () => {
            mockAddDoc.mockResolvedValue({ id: 'new-id' });
            const validData: ActivityRecordFormData = {
                beneficiaryId: 'b1',
                beneficiaryName: '홍길동',
                date: '2023-05-01',
                programCategory: '일상생활',
                supportContent: '지원내용',
                paymentApproved: false,
                paymentModified: false,
            };

            const result = await addActivityRecord('org1', 'user1', validData);
            
            expect(result).toBe('new-id');
            expect(mockAddDoc).toHaveBeenCalledTimes(1);
            expect(mockAddDoc.mock.calls[0][1]).toMatchObject({
                ...validData,
                orgId: 'org1',
                createdBy: 'user1',
            });
        });

        it('필드 누락 또는 잘못된 타입 입력 시 catch()에 정의된 기본값으로 채워져서 addDoc을 호출한다', async () => {
            mockAddDoc.mockResolvedValue({ id: 'new-id' });
            const invalidData = {
                beneficiaryId: 'b1',
                // beneficiaryName 누락
                date: '2023-05-01',
            } as any;

            const result = await addActivityRecord('org1', 'user1', invalidData);
            
            expect(result).toBe('new-id');
            expect(mockAddDoc).toHaveBeenCalledTimes(1);
            // beneficiaryName은 z.string().catch('') 이므로 빈 문자열로 들어감
            expect(mockAddDoc.mock.calls[0][1].beneficiaryName).toBe('');
        });
    });

    describe('updateActivityRecord', () => {
        it('partial 검증을 통과하는 데이터로 updateDoc을 호출한다', async () => {
            const partialData = { supportContent: '수정된 지원내용' };
            await updateActivityRecord('doc1', partialData);

            expect(mockUpdateDoc).toHaveBeenCalledTimes(1);
            expect(mockUpdateDoc.mock.calls[0][1]).toMatchObject({
                supportContent: '수정된 지원내용',
                updatedAt: 'mocked-server-timestamp'
            });
        });

        describe('동시편집 가드 (expectedUpdatedAt)', () => {
            const SEEN = '2026-01-01T00:00:00.000Z';

            it('서버 updatedAt이 기대값과 같으면 트랜잭션으로 수정하고 새 토큰을 반환한다', async () => {
                mockTxGet.mockResolvedValue({ exists: () => true, data: () => ({ updatedAt: SEEN }) });
                mockGetDoc.mockResolvedValue({ data: () => ({ updatedAt: '2026-02-02T00:00:00.000Z' }) });

                const result = await updateActivityRecord('doc1', { supportContent: 'x' }, SEEN);

                expect(mockRunTransaction).toHaveBeenCalledTimes(1);
                expect(mockTxUpdate).toHaveBeenCalledTimes(1);
                expect(mockUpdateDoc).not.toHaveBeenCalled();
                expect(result).toBe('2026-02-02T00:00:00.000Z');
            });

            it('서버 updatedAt이 기대값과 다르면 ActivityRecordConflictError를 던진다(덮어쓰지 않음)', async () => {
                mockTxGet.mockResolvedValue({ exists: () => true, data: () => ({ updatedAt: '2026-03-03T00:00:00.000Z' }) });

                await expect(updateActivityRecord('doc1', { supportContent: 'x' }, SEEN))
                    .rejects.toBeInstanceOf(ActivityRecordConflictError);
                expect(mockTxUpdate).not.toHaveBeenCalled();
            });

            it('오프라인이면 가드를 건너뛰고 기존 updateDoc으로 폴백한다', async () => {
                // navigator.onLine 은 프로토타입 속성이므로 own 속성으로 덮었다가 finally 에서 삭제해 복원
                Object.defineProperty(navigator, 'onLine', { value: false, configurable: true });
                try {
                    await updateActivityRecord('doc1', { supportContent: 'x' }, SEEN);
                    expect(mockUpdateDoc).toHaveBeenCalledTimes(1);
                    expect(mockRunTransaction).not.toHaveBeenCalled();
                } finally {
                    delete (navigator as any).onLine;
                }
            });

            it('구버전 문서(서버 updatedAt 없음)는 충돌 검증을 생략하고 수정한다', async () => {
                mockTxGet.mockResolvedValue({ exists: () => true, data: () => ({}) });
                mockGetDoc.mockResolvedValue({ data: () => ({}) });

                await updateActivityRecord('doc1', { supportContent: 'x' }, SEEN);
                expect(mockTxUpdate).toHaveBeenCalledTimes(1);
            });
        });
    });

    describe('getActivityRecordsByBeneficiariesAndDate', () => {
        it('이용자 ID 배열이 비어있으면 즉시 빈 배열을 반환한다', async () => {
            const result = await getActivityRecordsByBeneficiariesAndDate('org1', [], '2023-05-01');
            expect(result).toEqual([]);
            expect(mockGetDocs).not.toHaveBeenCalled();
        });

        it('이용자 ID가 10개를 초과하면 청크(chunk) 단위로 나누어 getDocs를 여러 번 호출한다', async () => {
            // 15명의 ID 생성
            const ids = Array.from({ length: 15 }, (_, i) => `b${i}`);
            
            mockGetDocs.mockResolvedValue({ docs: [] });

            await getActivityRecordsByBeneficiariesAndDate('org1', ids, '2023-05-01');

            // 15개이므로 chunkSize가 10이라면 2번 호출되어야 함
            expect(mockGetDocs).toHaveBeenCalledTimes(2);
        });
    });

    describe('confirmActivityRecord', () => {
        it('status를 completed로 변경하고 updatedAt을 갱신한다', async () => {
            await confirmActivityRecord('doc1');

            expect(mockUpdateDoc).toHaveBeenCalledTimes(1);
            expect(mockUpdateDoc.mock.calls[0][1]).toMatchObject({
                status: 'completed',
                updatedAt: 'mocked-server-timestamp'
            });
        });
    });

    describe('uploadActivityRecordsBatch', () => {
        const rec = (date: string, beneficiaryId: string): ActivityRecordFormData => ({
            beneficiaryId,
            beneficiaryName: `이름-${beneficiaryId}`,
            date,
            timeSlot: '오전',
            programCategory: '미술',
            supportContent: '지원',
            paymentApproved: false,
            paymentModified: false,
        });

        it('(날짜+이용자) 고유 조합마다 한 번씩 기존 문서를 조회한다', async () => {
            mockGetDocs.mockResolvedValue({ docs: [] });
            // (2026-01-02, b1) 2건 + (2026-01-03, b1) 1건 + (2026-01-02, b2) 1건 = 고유 3쌍
            const records = [
                rec('2026-01-02', 'b1'),
                rec('2026-01-02', 'b1'),
                rec('2026-01-03', 'b1'),
                rec('2026-01-02', 'b2'),
            ];

            const count = await uploadActivityRecordsBatch('org1', 'user1', records);

            expect(count).toBe(4);
            expect(mockGetDocs).toHaveBeenCalledTimes(3);
        });

        it('각 기록마다 orgId·yearMonth·createdBy를 포함해 batch.set을 호출한다', async () => {
            mockGetDocs.mockResolvedValue({ docs: [] });

            await uploadActivityRecordsBatch('org1', 'user1', [rec('2026-03-15', 'b1')]);

            expect(mockBatchSet).toHaveBeenCalledTimes(1);
            expect(mockBatchSet.mock.calls[0][1]).toMatchObject({
                beneficiaryId: 'b1',
                date: '2026-03-15',
                orgId: 'org1',
                yearMonth: '2026-03',
                createdBy: 'user1',
                createdAt: 'mocked-server-timestamp',
            });
            expect(mockBatchCommit).toHaveBeenCalled();
        });

        it('같은 날짜·이용자의 기존 문서를 삭제(덮어쓰기)한다', async () => {
            mockGetDocs.mockResolvedValue({ docs: [{ ref: 'old-ref-1' }, { ref: 'old-ref-2' }] });

            await uploadActivityRecordsBatch('org1', 'user1', [rec('2026-01-02', 'b1')]);

            expect(mockBatchDelete).toHaveBeenCalledTimes(2);
            expect(mockBatchDelete).toHaveBeenCalledWith('old-ref-1');
            expect(mockBatchDelete).toHaveBeenCalledWith('old-ref-2');
        });

        it('업로드 후 localCache 를 무효화한다 (60초 stale 방지 + 하이브리드 리스너 재동기화 트리거)', async () => {
            mockGetDocs.mockResolvedValue({ docs: [] });
            const invalidated = vi.fn();
            const unsubscribe = localCache.subscribe('activityRecords_', invalidated);
            try {
                await uploadActivityRecordsBatch('org1', 'user1', [rec('2026-01-02', 'b1')]);
                expect(invalidated).toHaveBeenCalledTimes(1);
            } finally {
                unsubscribe();
            }
        });
    });

});
