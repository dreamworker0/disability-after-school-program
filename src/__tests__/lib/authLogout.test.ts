/**
 * logout — 공용 PC 에 기관 데이터를 남기지 않는다 (2026-12 보안 점검)
 *
 * 로그아웃은 로그인 상태만 끊는 게 아니라 Firestore 로컬 저장소·월별 활동 캐시·Storage 이미지 캐시를
 * 지우고 로그인 화면으로 새로 이동해야 한다. 지우기가 실패해도 로그아웃은 끝까지 진행한다.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const signOut = vi.fn();
const terminate = vi.fn();
const clearIndexedDbPersistence = vi.fn();
const clearAllMonths = vi.fn();

vi.mock('firebase/auth', () => ({
    signInWithPopup: vi.fn(),
    getRedirectResult: vi.fn(),
    signOut: (...a: unknown[]) => signOut(...a),
}));
vi.mock('firebase/firestore', () => ({
    terminate: (...a: unknown[]) => terminate(...a),
    clearIndexedDbPersistence: (...a: unknown[]) => clearIndexedDbPersistence(...a),
}));
vi.mock('../../lib/firebase', () => ({ auth: { name: 'auth' }, db: { name: 'db' }, googleProvider: {} }));
vi.mock('../../lib/monthCache', () => ({ clearAllMonths: (...a: unknown[]) => clearAllMonths(...a) }));
vi.mock('../../lib/env', () => ({ isNativeApp: () => false }));
vi.mock('../../lib/logger', () => ({ logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn() } }));

import { logout } from '../../lib/auth';

describe('logout', () => {
    const assign = vi.fn();
    const cachesDelete = vi.fn();

    beforeEach(() => {
        vi.clearAllMocks();
        signOut.mockResolvedValue(undefined);
        terminate.mockResolvedValue(undefined);
        clearIndexedDbPersistence.mockResolvedValue(undefined);
        clearAllMonths.mockResolvedValue(undefined);
        cachesDelete.mockResolvedValue(true);
        vi.stubGlobal('caches', { delete: cachesDelete });
        Object.defineProperty(window, 'location', { value: { assign }, writable: true, configurable: true });
    });

    it('로그아웃 뒤 Firestore 저장소·월별 캐시·이미지 캐시를 지우고 로그인 화면으로 새로 이동한다', async () => {
        await logout();

        expect(signOut).toHaveBeenCalledTimes(1);
        expect(clearAllMonths).toHaveBeenCalledTimes(1);
        expect(cachesDelete).toHaveBeenCalledWith('firebase-storage');
        expect(terminate).toHaveBeenCalledWith({ name: 'db' });
        expect(clearIndexedDbPersistence).toHaveBeenCalledWith({ name: 'db' });
        // terminate 가 먼저여야 저장소를 지울 수 있다
        expect(terminate.mock.invocationCallOrder[0]).toBeLessThan(clearIndexedDbPersistence.mock.invocationCallOrder[0]);
        expect(assign).toHaveBeenCalledWith('/login');
    });

    it('Firestore 저장소 삭제가 실패해도(다른 탭 사용 중 등) 로그인 화면으로 이동한다', async () => {
        clearIndexedDbPersistence.mockRejectedValue(new Error('failed-precondition'));

        await logout();

        expect(assign).toHaveBeenCalledWith('/login');
    });

    it('로그아웃 자체가 실패하면 저장소를 건드리지 않고 오류를 그대로 던진다', async () => {
        signOut.mockRejectedValue(new Error('network'));

        await expect(logout()).rejects.toThrow('network');
        expect(terminate).not.toHaveBeenCalled();
        expect(assign).not.toHaveBeenCalled();
    });
});
