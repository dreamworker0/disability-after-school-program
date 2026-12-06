import { cleanupExpiredRateLimits } from '../utils/rateLimit';

// Firestore mock
const mockGet = jest.fn();
const mockSet = jest.fn();
const mockDelete = jest.fn();
const mockRunTransaction = jest.fn();
const mockBatchCommit = jest.fn();
const mockBatchDelete = jest.fn();

const mockDocRef = { id: 'test-doc' };
const mockBatch = { delete: mockBatchDelete, commit: mockBatchCommit };

jest.mock('firebase-admin/firestore', () => ({
    getFirestore: () => ({
        collection: () => ({
            doc: () => mockDocRef,
            where: () => ({
                limit: () => ({
                    get: mockGet,
                }),
            }),
        }),
        batch: () => mockBatch,
        runTransaction: mockRunTransaction,
    }),
    FieldValue: {
        increment: (n: number) => ({ _increment: n }),
        serverTimestamp: () => ({ _serverTimestamp: true }),
    },
}));

jest.mock('firebase-functions/https', () => ({
    HttpsError: class HttpsError extends Error {
        code: string;
        constructor(code: string, message: string) {
            super(message);
            this.code = code;
            this.name = 'HttpsError';
        }
    },
}));

describe('rateLimit — Rate Limiting 유틸리티', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        jest.spyOn(console, 'log').mockImplementation();
        jest.spyOn(console, 'warn').mockImplementation();
    });

    afterEach(() => {
        jest.restoreAllMocks();
    });

    describe('cleanupExpiredRateLimits()', () => {
        it('만료된 문서가 없으면 0을 반환한다', async () => {
            mockGet.mockResolvedValue({ empty: true, docs: [], size: 0 });

            const count = await cleanupExpiredRateLimits();

            expect(count).toBe(0);
            expect(mockBatchCommit).not.toHaveBeenCalled();
        });

        it('만료된 문서를 삭제하고 개수를 반환한다', async () => {
            const mockDocs = [
                { ref: { id: 'doc1' } },
                { ref: { id: 'doc2' } },
                { ref: { id: 'doc3' } },
            ];
            mockGet.mockResolvedValue({ empty: false, docs: mockDocs, size: 3 });
            mockBatchCommit.mockResolvedValue(undefined);

            const count = await cleanupExpiredRateLimits();

            expect(count).toBe(3);
            expect(mockBatchDelete).toHaveBeenCalledTimes(3);
            expect(mockBatchCommit).toHaveBeenCalledTimes(1);
        });

        // 한 번에 450건만 지우면 그보다 많이 쌓였을 때 영원히 따라잡지 못한다.
        // (이 함수는 오랫동안 아무 데서도 호출되지 않아 `_rateLimits` 가 계속 커질 수 있었다)
        it('가득 찬 배치가 나오면 비워질 때까지 반복해서 지운다', async () => {
            const fullBatch = {
                empty: false,
                docs: Array.from({ length: 450 }, (_, i) => ({ ref: { id: `doc${i}` } })),
                size: 450,
            };
            const lastBatch = {
                empty: false,
                docs: [{ ref: { id: 'tail' } }],
                size: 1,
            };
            mockGet
                .mockResolvedValueOnce(fullBatch)
                .mockResolvedValueOnce(lastBatch);
            mockBatchCommit.mockResolvedValue(undefined);

            const count = await cleanupExpiredRateLimits();

            expect(count).toBe(451);
            expect(mockBatchCommit).toHaveBeenCalledTimes(2);
        });

        it('한 실행에서 무한정 돌지 않는다 (배치 수 상한)', async () => {
            const fullBatch = {
                empty: false,
                docs: Array.from({ length: 450 }, (_, i) => ({ ref: { id: `doc${i}` } })),
                size: 450,
            };
            mockGet.mockResolvedValue(fullBatch);
            mockBatchCommit.mockResolvedValue(undefined);

            const count = await cleanupExpiredRateLimits();

            expect(mockBatchCommit).toHaveBeenCalledTimes(20);
            expect(count).toBe(450 * 20);
        });
    });
});
