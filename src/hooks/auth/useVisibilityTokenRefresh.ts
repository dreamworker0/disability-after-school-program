import { useEffect } from 'react';
import { User as FirebaseUser } from 'firebase/auth';
import { refreshTokenSilently } from '../../lib/tokenRefresh';

export function useVisibilityTokenRefresh(firebaseUser: FirebaseUser | null) {
    useEffect(() => {
        // 탭 복귀 시 토큰 선갱신 — 백그라운드 탭의 토큰 만료로 인한 강제 로그아웃 방지
        const handleVisibilityChange = () => {
            if (document.visibilityState === 'visible' && firebaseUser && !firebaseUser.isAnonymous) {
                refreshTokenSilently(firebaseUser);
            }
        };
        
        document.addEventListener('visibilitychange', handleVisibilityChange);
        
        return () => {
            document.removeEventListener('visibilitychange', handleVisibilityChange);
        };
    }, [firebaseUser]);
}
