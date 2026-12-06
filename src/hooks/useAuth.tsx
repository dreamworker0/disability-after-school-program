/* eslint-disable react-refresh/only-export-components */
import { useState, useEffect, useMemo, createContext, useContext, ReactNode } from 'react';
import { onAuthStateChanged, User as FirebaseUser } from 'firebase/auth';
import { auth, authReady } from '../lib/firebase';
import { handleRedirectResult } from '../lib/auth';
import type { User as UserDoc } from '../types/user';
import { logger } from '../lib/logger';
import { useUserSync } from './auth/useUserSync';
import { useVisibilityTokenRefresh } from './auth/useVisibilityTokenRefresh';

interface AuthContextType {
    user: FirebaseUser | null;
    userData: UserDoc | null;
    loading: boolean;
    isSuperAdmin: boolean;
    orgDeleted: boolean;
    refreshUserData: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
    const [user, setUser] = useState<FirebaseUser | null>(null);
    const [authLoading, setAuthLoading] = useState(true);
    const [authReadyFinished, setAuthReadyFinished] = useState(false);

    // 1. Firebase 인증 상태 리스너 설정
    useEffect(() => {
        let cancelled = false;
        // 구독 해제 함수는 비동기(authReady 이후)로 생기므로 바깥 변수에 들고 있다가 cleanup 에서 부른다.
        // 예전에는 .then 콜백 안에서 return 해 버려 아무도 받지 않았고, 언마운트(개발 모드 StrictMode 의
        // 이중 마운트 포함)마다 onAuthStateChanged 리스너가 남아 쌓였다.
        let unsubscribeAuth: (() => void) | null = null;

        // persistence 설정 완료 후 onAuthStateChanged 구독 시작
        authReady.then(() => {
            if (cancelled) return;
            setAuthReadyFinished(true);

            // Redirect 로그인 복귀 시 에러 확인
            handleRedirectResult().catch((err) => {
                logger.error('Redirect 로그인 에러:', err);
            });

            unsubscribeAuth = onAuthStateChanged(auth, (firebaseUser) => {
                // 익명 사용자는 비로그인으로 취급한다.
                if (firebaseUser && !firebaseUser.isAnonymous) {
                    setUser(firebaseUser);
                } else {
                    setUser(null);
                }
                setAuthLoading(false);
            });
        });

        return () => {
            cancelled = true;
            unsubscribeAuth?.();
        };
    }, []);

    // 2. 가시성 변경 시 토큰 자동 갱신
    useVisibilityTokenRefresh(user);

    // 3. 사용자 및 기관 데이터 Firestore 동기화
    const { userData, orgDeleted, loading: syncLoading } = useUserSync(user);

    // 4. 로딩 타임아웃 방어 로직
    const [isTimeout, setIsTimeout] = useState(false);
    useEffect(() => {
        const loading = authLoading || syncLoading;
        if (!loading) {
             
            setIsTimeout(false);
            return;
        }

        const timeout = setTimeout(() => {
            console.debug('로딩 타임아웃 - Firestore 연결이 느려 로딩을 강제 해제합니다');
            setIsTimeout(true);
        }, 10000);

        return () => clearTimeout(timeout);
    }, [authLoading, syncLoading]);

    // 최종 로딩 상태는 auth, sync 가 끝나기를 기다리거나, 타임아웃 발생 시 해제됨
    const isOverallLoading = (!authReadyFinished || authLoading || syncLoading) && !isTimeout;

    const isSuperAdmin = userData?.role === 'superAdmin';

    // Provider가 전체 앱을 감싸므로 value 참조가 렌더마다 바뀌면 모든 useAuth 소비자가 재렌더된다.
    const value = useMemo<AuthContextType>(() => ({
        user,
        userData,
        loading: isOverallLoading,
        isSuperAdmin,
        orgDeleted,
        refreshUserData: async () => {
            // onSnapshot이 자동으로 처리하므로 수동 새로고침 불필요
        },
    }), [user, userData, isOverallLoading, isSuperAdmin, orgDeleted]);

    return (
        <AuthContext.Provider value={value}>
            {children}
        </AuthContext.Provider>
    );
}

export function useAuth() {
    const context = useContext(AuthContext);

    // E2E 테스트를 위한 Mock Auth 처리 (localStorage 기반으로 변경)
    // VITE_E2E_MOCK 은 dev 서버(playwright.config)와 CI 빌드에서만 'true' —
    // 배포 빌드에서는 조건이 상수 false 가 되어 이 우회 경로가 번들에서 제거된다.
    if (import.meta.env.VITE_E2E_MOCK === 'true' && typeof window !== 'undefined' && localStorage.getItem('E2E_MOCK_AUTH') === 'true') {
        return {
            user: { uid: 'e2e-mock-user-id', email: 'e2e@example.com' } as unknown as FirebaseUser,
            userData: { id: 'e2e-mock-user-id', role: 'admin', status: 'active', organizationId: 'e2e-mock-org' } as unknown as UserDoc,
            loading: false,
            isSuperAdmin: false,
            orgDeleted: false,
            refreshUserData: async () => {},
        };
    }

    if (!context) {
        throw new Error('useAuth는 AuthProvider 내부에서 사용해야 합니다');
    }
    return context;
}
