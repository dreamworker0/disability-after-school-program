import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';

// ─────────────────────────────────────────────
// 외부 의존성 Mock (import보다 반드시 위에)
// ─────────────────────────────────────────────

// onSnapshot 콜백을 테스트에서 직접 호출하기 위해 외부 변수로 캡처
type SnapCallback = (snap: object) => void;
type ErrCallback = (err: object) => void;

let captureUserCallback: SnapCallback = () => {};
let captureUserErrCallback: ErrCallback = () => {};
let captureOrgCallback: SnapCallback = () => {};
let onSnapshotCallCount = 0;

const mockUnsubscribeUser = vi.fn();
const mockUnsubscribeOrg = vi.fn();

vi.mock('firebase/firestore', () => ({
    // userSchema → common.ts(timestampSchema) 가 z.instanceof(Timestamp) 를 참조하므로 mock 에 포함
    Timestamp: class Timestamp { toDate() { return new Date(); } },
    clearIndexedDbPersistence: vi.fn().mockResolvedValue(undefined),
    doc: vi.fn((_db, collection, _id) => ({ _collection: collection })),
    onSnapshot: vi.fn((docRef, callback, errCallback) => {
        onSnapshotCallCount++;
        const col = (docRef as { _collection: string })._collection;
        if (col === 'users') {
            captureUserCallback = callback as SnapCallback;
            captureUserErrCallback = (errCallback as ErrCallback) ?? (() => {});
            return mockUnsubscribeUser;
        }
        // organizations 감시
        captureOrgCallback = callback as SnapCallback;
        return mockUnsubscribeOrg;
    }),
}));

vi.mock('../../lib/firebase', () => ({
    db: {},
}));

const mockRefreshTokenSilently = vi.fn().mockResolvedValue(undefined);
const mockRefreshToken = vi.fn().mockResolvedValue(undefined);

vi.mock('../../lib/tokenRefresh', () => ({
    refreshTokenSilently: (...args: unknown[]) => mockRefreshTokenSilently(...args),
    refreshToken: (...args: unknown[]) => mockRefreshToken(...args),
}));

const mockLogout = vi.fn().mockResolvedValue(undefined);

vi.mock('../../lib/auth', () => ({
    logout: () => mockLogout(),
}));

vi.mock('../../lib/sentry', () => ({
    setSentryUser: vi.fn(),
}));

vi.mock('../../lib/toast', () => ({
    toast: { error: vi.fn() },
    default: { error: vi.fn() },
}));

// ─────────────────────────────────────────────
// 테스트 대상 import (mock 선언 이후)
// ─────────────────────────────────────────────
import { useUserSync } from '../../hooks/auth/useUserSync';

// ─────────────────────────────────────────────
// 헬퍼: 가짜 Firebase 유저 생성
// ─────────────────────────────────────────────
function makeFirebaseUser(uid = 'test-uid', isAnonymous = false) {
    return {
        uid,
        email: `${uid}@test.com`,
        isAnonymous,
        getIdToken: vi.fn().mockResolvedValue('mock-token'),
    };
}

/** 가짜 Firestore 스냅샷 생성 */
function makeSnap(exists: boolean, data?: object, id = 'test-uid') {
    return {
        exists: () => exists,
        id,
        data: () => data ?? {},
    };
}

// ─────────────────────────────────────────────
// describe 그룹
// ─────────────────────────────────────────────

describe('useUserSync', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        onSnapshotCallCount = 0;
        captureUserCallback = () => {};
        captureUserErrCallback = () => {};
        captureOrgCallback = () => {};
    });

    // ─────────────────────────────────
    // 1) 초기 상태
    // ─────────────────────────────────
    describe('초기 상태', () => {
        it('firebaseUser가 null이면 loading: false, userData: null을 반환한다', async () => {
            const { result } = renderHook(() => useUserSync(null));

            await waitFor(() => {
                expect(result.current.loading).toBe(false);
            });

            expect(result.current.userData).toBeNull();
            expect(result.current.orgDeleted).toBe(false);
        });

        it('익명 사용자(isAnonymous: true)이면 loading: false, userData: null을 반환한다', async () => {
            const anonUser = makeFirebaseUser('anon-uid', true);
            const { result } = renderHook(() => useUserSync(anonUser as never));

            await waitFor(() => {
                expect(result.current.loading).toBe(false);
            });

            expect(result.current.userData).toBeNull();
        });

        it('firebaseUser가 있으면 스냅샷 이벤트 도착 전까지 loading: true를 유지한다', async () => {
            const user = makeFirebaseUser();
            const { result } = renderHook(() => useUserSync(user as never));

            // 아직 captureUserCallback을 호출하지 않은 상태
            expect(result.current.loading).toBe(true);
        });
    });

    // ─────────────────────────────────
    // 2) 정상 유저 데이터 수신
    // ─────────────────────────────────
    describe('정상 유저 데이터 수신', () => {
        it('유저 문서가 존재하면 userData를 설정하고 loading: false가 된다', async () => {
            const user = makeFirebaseUser('uid-001');
            const { result } = renderHook(() => useUserSync(user as never));

            // Firestore 유저 스냅샷 이벤트 발생 (organizationId 없음 → 기관 감시 없음)
            await act(async () => {
                captureUserCallback(
                    makeSnap(true, { name: '홍길동', role: 'staff', organizationId: null }, 'uid-001')
                );
                // refreshTokenSilently가 resolve되도록 flush
                await mockRefreshTokenSilently.mock.results[0]?.value;
            });

            await waitFor(() => {
                expect(result.current.loading).toBe(false);
            });

            expect(result.current.userData?.name).toBe('홍길동');
            expect(result.current.userData?.id).toBe('uid-001');
        });

        it('organizationId가 있는 유저는 기관 감시 onSnapshot도 추가로 구독한다', async () => {
            const user = makeFirebaseUser('uid-002');
            const { result: _result } = renderHook(() => useUserSync(user as never));

            await act(async () => {
                captureUserCallback(
                    makeSnap(true, { name: '김관리', role: 'admin', organizationId: 'org-xyz' }, 'uid-002')
                );
                await mockRefreshTokenSilently.mock.results[0]?.value;
            });

            // users + organizations 두 번 구독
            await waitFor(() => {
                expect(onSnapshotCallCount).toBe(2);
            });
        });

        it('superAdmin은 organizationId가 있어도 기관 상태를 감시하지 않는다', async () => {
            const user = makeFirebaseUser('uid-super');
            renderHook(() => useUserSync(user as never));

            await act(async () => {
                captureUserCallback(
                    makeSnap(true, { name: '슈퍼어드민', role: 'superAdmin', organizationId: 'org-abc' }, 'uid-super')
                );
                await mockRefreshTokenSilently.mock.results[0]?.value;
            });

            // users 1번만 구독 (organizations 미구독)
            await waitFor(() => {
                expect(onSnapshotCallCount).toBe(1);
            });
        });
    });

    // ─────────────────────────────────
    // 3) 유저 문서 없음
    // ─────────────────────────────────
    describe('유저 문서가 없는 경우', () => {
        it('exists()가 false이면 userData: null, loading: false를 반환한다', async () => {
            const user = makeFirebaseUser('ghost-uid');
            const { result } = renderHook(() => useUserSync(user as never));

            await act(async () => {
                captureUserCallback(makeSnap(false));
            });

            await waitFor(() => {
                expect(result.current.loading).toBe(false);
            });

            expect(result.current.userData).toBeNull();
        });
    });

    // ─────────────────────────────────
    // 4) 기관 삭제 감지
    // ─────────────────────────────────
    describe('기관 삭제(orgDeleted) 감지', () => {
        it('기관 문서가 존재하지 않으면 orgDeleted: true가 된다', async () => {
            const user = makeFirebaseUser('uid-003');
            const { result } = renderHook(() => useUserSync(user as never));

            await act(async () => {
                captureUserCallback(
                    makeSnap(true, { name: '이용자', role: 'staff', organizationId: 'org-deleted' }, 'uid-003')
                );
                await mockRefreshTokenSilently.mock.results[0]?.value;
            });

            await act(async () => {
                // 기관 문서 없음
                captureOrgCallback(makeSnap(false));
            });

            expect(result.current.orgDeleted).toBe(true);
        });

        it('기관 status가 "deleted"이면 orgDeleted: true가 된다', async () => {
            const user = makeFirebaseUser('uid-004');
            const { result } = renderHook(() => useUserSync(user as never));

            await act(async () => {
                captureUserCallback(
                    makeSnap(true, { name: '이용자2', role: 'staff', organizationId: 'org-soft-deleted' }, 'uid-004')
                );
                await mockRefreshTokenSilently.mock.results[0]?.value;
            });

            await act(async () => {
                captureOrgCallback(makeSnap(true, { status: 'deleted' }));
            });

            expect(result.current.orgDeleted).toBe(true);
        });

        it('기관 status가 "active"이면 orgDeleted: false를 유지한다', async () => {
            const user = makeFirebaseUser('uid-005');
            const { result } = renderHook(() => useUserSync(user as never));

            await act(async () => {
                captureUserCallback(
                    makeSnap(true, { name: '정상이용자', role: 'staff', organizationId: 'org-active' }, 'uid-005')
                );
                await mockRefreshTokenSilently.mock.results[0]?.value;
            });

            await act(async () => {
                captureOrgCallback(makeSnap(true, { status: 'active' }));
            });

            expect(result.current.orgDeleted).toBe(false);
        });
    });

    // ─────────────────────────────────
    // 5) uid 불일치 보호 (isUserMismatched)
    // ─────────────────────────────────
    describe('uid 변경 시 effectiveLoading 보호', () => {
        it('firebaseUser uid가 변경되면 새 데이터가 도착할 때까지 loading: true가 된다', async () => {
            const userA = makeFirebaseUser('uid-A');
            const userB = makeFirebaseUser('uid-B');

            const { result, rerender } = renderHook(
                ({ user }) => useUserSync(user as never),
                { initialProps: { user: userA } }
            );

            // A 유저 데이터 정착
            await act(async () => {
                captureUserCallback(
                    makeSnap(true, { name: 'A유저', role: 'staff', organizationId: null }, 'uid-A')
                );
                await mockRefreshTokenSilently.mock.results[0]?.value;
            });

            await waitFor(() => {
                expect(result.current.loading).toBe(false);
            });

            // B 유저로 교체 → isUserMismatched = true → effectiveLoading = true
            rerender({ user: userB });
            expect(result.current.loading).toBe(true);
        });
    });

    // ─────────────────────────────────
    // 6) 언마운트 시 구독 해제
    // ─────────────────────────────────
    describe('언마운트 시 정리(cleanup)', () => {
        it('언마운트 시 유저 onSnapshot 구독이 해제된다', async () => {
            const user = makeFirebaseUser('uid-cleanup');
            const { unmount } = renderHook(() => useUserSync(user as never));

            await act(async () => {
                captureUserCallback(
                    makeSnap(true, { name: '정리테스트', role: 'staff', organizationId: null }, 'uid-cleanup')
                );
                await mockRefreshTokenSilently.mock.results[0]?.value;
            });

            unmount();

            expect(mockUnsubscribeUser).toHaveBeenCalled();
        });

        it('언마운트 시 firebaseUser가 null이면 구독 해제를 호출하지 않는다', () => {
            const { unmount } = renderHook(() => useUserSync(null));
            unmount();

            expect(mockUnsubscribeUser).not.toHaveBeenCalled();
        });
    });

    // ─────────────────────────────────
    // 7) permission-denied 에러 처리
    // ─────────────────────────────────
    describe('permission-denied 에러 처리', () => {
        it('permission-denied 에러 발생 시 refreshToken 호출 후 재시도한다', async () => {
            const user = makeFirebaseUser('uid-retry');
            renderHook(() => useUserSync(user as never));

            await act(async () => {
                captureUserErrCallback({ code: 'permission-denied' });
                await mockRefreshToken.mock.results[0]?.value;
            });

            expect(mockRefreshToken).toHaveBeenCalled();
        });

        it('permission-denied가 아닌 에러는 재시도 없이 userData: null로 처리된다', async () => {
            const user = makeFirebaseUser('uid-err');
            const { result } = renderHook(() => useUserSync(user as never));

            await act(async () => {
                captureUserErrCallback({ code: 'unavailable' });
            });

            await waitFor(() => {
                expect(result.current.loading).toBe(false);
            });

            expect(result.current.userData).toBeNull();
            expect(mockRefreshToken).not.toHaveBeenCalled();
        });
    });
});
