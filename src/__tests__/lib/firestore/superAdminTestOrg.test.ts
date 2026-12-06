/**
 * ensureSuperAdminTestOrg — 슈퍼관리자 테스트 기관 준비 로직
 *
 * 핵심 보장:
 *  - 두 번 눌러도 기관이 늘어나지 않는다(기존 기관 재사용)
 *  - 삭제/탈퇴된 기관은 되살리지 않고 새로 만든다
 *  - 어느 경로든 users/{uid}.organizationId 연결은 반드시 맞춰준다
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockGetDocs = vi.fn();
const mockUpdateDoc = vi.fn();
const mockCreateOrganization = vi.fn();
const mockUpdateOrganization = vi.fn();
const mockRegenerateInviteCode = vi.fn().mockResolvedValue('ABC234');

vi.mock('firebase/firestore', () => ({
    doc: vi.fn((_db, col, id) => ({ col, id })),
    updateDoc: (...args: unknown[]) => mockUpdateDoc(...args),
    collection: vi.fn(() => ({ withConverter: vi.fn(() => 'orgs-ref') })),
    query: vi.fn((...args: unknown[]) => args),
    where: vi.fn((f, op, v) => ({ f, op, v })),
    getDocs: (...args: unknown[]) => mockGetDocs(...args),
    serverTimestamp: vi.fn(() => 'mock-ts'),
}));

vi.mock('../../../lib/firebase', () => ({ db: {} }));
vi.mock('../../../lib/sentry', () => ({ captureError: vi.fn() }));
vi.mock('../../../schemas', () => ({
    createZodConverter: vi.fn(() => ({})),
    organizationSchema: {},
}));

vi.mock('../../../lib/firestore/organizations', () => ({
    createOrganizationAsSuperAdmin: (...args: unknown[]) => mockCreateOrganization(...args),
    updateOrganization: (...args: unknown[]) => mockUpdateOrganization(...args),
    regenerateInviteCode: (...args: unknown[]) => mockRegenerateInviteCode(...args),
}));

import { ensureSuperAdminTestOrg, SUPER_ADMIN_TEST_ORG_NAME } from '../../../lib/firestore/superAdminTestOrg';

/** getDocs 결과를 흉내내는 헬퍼 */
const snapOf = (orgs: { id: string; data: Record<string, unknown> }[]) => ({
    docs: orgs.map(o => ({ id: o.id, data: () => o.data })),
});

describe('ensureSuperAdminTestOrg', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mockCreateOrganization.mockResolvedValue('new-org');
        mockUpdateOrganization.mockResolvedValue(undefined);
        mockUpdateDoc.mockResolvedValue(undefined);
    });

    it('테스트 기관이 없으면 새로 만들고 승인 상태로 전환한다', async () => {
        mockGetDocs.mockResolvedValue(snapOf([]));

        const orgId = await ensureSuperAdminTestOrg('sa-uid', 'sa@example.com');

        expect(orgId).toBe('new-org');
        expect(mockCreateOrganization).toHaveBeenCalledWith(expect.objectContaining({
            name: SUPER_ADMIN_TEST_ORG_NAME,
            applicantUid: 'sa-uid',
            isTestOrg: true,
        }));
        // 자가 승인 방지를 위해 생성은 pending, 승인은 별도 update 경로로 처리한다.
        expect(mockUpdateOrganization).toHaveBeenCalledWith('new-org', expect.objectContaining({
            status: 'approved',
        }));
        // 초대 코드는 서버 콜러블이 발급한다 — 클라이언트가 inviteCode 를 직접 쓰지 않는다.
        expect(mockRegenerateInviteCode).toHaveBeenCalledWith('new-org');
        expect(mockUpdateOrganization.mock.calls[0][1]).not.toHaveProperty('inviteCode');
    });

    it('이미 만든 테스트 기관이 있으면 새로 만들지 않는다', async () => {
        mockGetDocs.mockResolvedValue(snapOf([
            { id: 'existing-org', data: { name: SUPER_ADMIN_TEST_ORG_NAME, status: 'approved', isTestOrg: true } },
        ]));

        const orgId = await ensureSuperAdminTestOrg('sa-uid');

        expect(orgId).toBe('existing-org');
        expect(mockCreateOrganization).not.toHaveBeenCalled();
    });

    it('삭제·탈퇴된 테스트 기관은 되살리지 않고 새로 만든다', async () => {
        mockGetDocs.mockResolvedValue(snapOf([
            { id: 'dead-org', data: { name: SUPER_ADMIN_TEST_ORG_NAME, status: 'deleted', isTestOrg: true } },
            { id: 'gone-org', data: { name: SUPER_ADMIN_TEST_ORG_NAME, status: 'withdrawn', isTestOrg: true } },
        ]));

        const orgId = await ensureSuperAdminTestOrg('sa-uid');

        expect(orgId).toBe('new-org');
        expect(mockCreateOrganization).toHaveBeenCalled();
    });

    it('신청자가 같아도 테스트 기관이 아닌 기관은 재사용하지 않는다', async () => {
        mockGetDocs.mockResolvedValue(snapOf([
            { id: 'real-org', data: { name: '진짜복지관', status: 'approved' } },
        ]));

        const orgId = await ensureSuperAdminTestOrg('sa-uid');

        expect(orgId).toBe('new-org');
    });

    it('기존 기관을 재사용할 때도 계정 소속 연결을 맞춘다', async () => {
        mockGetDocs.mockResolvedValue(snapOf([
            { id: 'existing-org', data: { name: SUPER_ADMIN_TEST_ORG_NAME, status: 'approved', isTestOrg: true } },
        ]));

        await ensureSuperAdminTestOrg('sa-uid');

        expect(mockUpdateDoc).toHaveBeenCalledWith(
            expect.objectContaining({ col: 'users', id: 'sa-uid' }),
            { organizationId: 'existing-org' },
        );
    });

    it('새로 만든 경우에도 계정 소속을 연결한다', async () => {
        mockGetDocs.mockResolvedValue(snapOf([]));

        await ensureSuperAdminTestOrg('sa-uid');

        expect(mockUpdateDoc).toHaveBeenCalledWith(
            expect.objectContaining({ col: 'users', id: 'sa-uid' }),
            { organizationId: 'new-org' },
        );
    });
});
