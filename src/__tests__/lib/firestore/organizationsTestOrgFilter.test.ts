/**
 * 기관 통계에서 테스트 기관 제외
 *
 * 슈퍼관리자 전용 테스트 기관은 실제 서비스 지표가 아니므로 카운트·활성 기관 집계에서
 * 빠져야 한다. 반대로 기관 관리 목록에서는 보여야 삭제·관리가 가능하므로,
 * 목록 조회는 옵션을 준 경우에만 걸러낸다.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockGetDocs = vi.fn();
const mockGetCountFromServer = vi.fn();

vi.mock('firebase/firestore', () => ({
    doc: vi.fn(),
    getDoc: vi.fn(),
    updateDoc: vi.fn(),
    collection: vi.fn(() => ({ withConverter: vi.fn(() => 'orgs-ref') })),
    query: vi.fn((...args: unknown[]) => args),
    where: vi.fn((f, op, v) => ({ f, op, v })),
    getDocs: (...args: unknown[]) => mockGetDocs(...args),
    addDoc: vi.fn(),
    getCountFromServer: (...args: unknown[]) => mockGetCountFromServer(...args),
    orderBy: vi.fn(),
    limit: vi.fn(),
    serverTimestamp: vi.fn(() => 'mock-ts'),
    writeBatch: vi.fn(),
}));

vi.mock('firebase/functions', () => ({
    getFunctions: vi.fn(),
    httpsCallable: vi.fn(),
}));

vi.mock('../../../lib/firebase', () => ({ default: {}, db: {} }));
vi.mock('../../../lib/sentry', () => ({ captureError: vi.fn() }));
vi.mock('../../../schemas', () => ({
    createZodConverter: vi.fn(() => ({})),
    organizationSchema: {},
}));

import {
    getApprovedOrganizationsCount,
    getPendingOrganizationsCount,
    getApprovedOrganizations,
} from '../../../lib/firestore/organizations';

const snapOf = (orgs: Record<string, unknown>[]) => ({
    docs: orgs.map((o, i) => ({ id: `org${i}`, data: () => o })),
});

describe('기관 통계 — 테스트 기관 제외', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('승인 기관 수에서 승인 상태 테스트 기관을 뺀다', async () => {
        mockGetCountFromServer.mockResolvedValue({ data: () => ({ count: 10 }) });
        mockGetDocs.mockResolvedValue(snapOf([
            { name: '테스트00기관', status: 'approved', isTestOrg: true },
        ]));

        await expect(getApprovedOrganizationsCount()).resolves.toBe(9);
    });

    it('상태가 다른 테스트 기관은 빼지 않는다', async () => {
        mockGetCountFromServer.mockResolvedValue({ data: () => ({ count: 10 }) });
        // 승인 카운트를 구하는데 테스트 기관은 pending → 차감 대상이 아니다.
        mockGetDocs.mockResolvedValue(snapOf([
            { name: '테스트00기관', status: 'pending', isTestOrg: true },
        ]));

        await expect(getApprovedOrganizationsCount()).resolves.toBe(10);
    });

    it('대기 기관 수에서도 테스트 기관을 뺀다', async () => {
        mockGetCountFromServer.mockResolvedValue({ data: () => ({ count: 3 }) });
        mockGetDocs.mockResolvedValue(snapOf([
            { name: '테스트00기관', status: 'pending', isTestOrg: true },
        ]));

        await expect(getPendingOrganizationsCount()).resolves.toBe(2);
    });

    it('테스트 기관 조회가 실패해도 통계는 원래 값으로 보여준다', async () => {
        mockGetCountFromServer.mockResolvedValue({ data: () => ({ count: 7 }) });
        mockGetDocs.mockRejectedValue(new Error('permission-denied'));

        await expect(getApprovedOrganizationsCount()).resolves.toBe(7);
    });

    it('카운트가 어긋나도 음수가 되지 않는다', async () => {
        mockGetCountFromServer.mockResolvedValue({ data: () => ({ count: 0 }) });
        mockGetDocs.mockResolvedValue(snapOf([
            { name: '테스트00기관', status: 'approved', isTestOrg: true },
        ]));

        await expect(getApprovedOrganizationsCount()).resolves.toBe(0);
    });

    it('목록은 기본적으로 테스트 기관을 포함한다 (기관 관리에서 삭제 가능해야 함)', async () => {
        mockGetDocs.mockResolvedValue(snapOf([
            { name: '진짜복지관', status: 'approved' },
            { name: '테스트00기관', status: 'approved', isTestOrg: true },
        ]));

        const orgs = await getApprovedOrganizations();
        expect(orgs).toHaveLength(2);
    });

    it('excludeTestOrgs 옵션을 주면 목록에서 테스트 기관을 뺀다', async () => {
        mockGetDocs.mockResolvedValue(snapOf([
            { name: '진짜복지관', status: 'approved' },
            { name: '테스트00기관', status: 'approved', isTestOrg: true },
        ]));

        const orgs = await getApprovedOrganizations({ excludeTestOrgs: true });
        expect(orgs.map(o => o.name)).toEqual(['진짜복지관']);
    });
});
