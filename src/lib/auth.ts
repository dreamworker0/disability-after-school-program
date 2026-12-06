import { signInWithPopup, signOut, getRedirectResult } from 'firebase/auth';
import type { AuthError } from 'firebase/auth';
import { auth, googleProvider } from './firebase';
import { logger } from './logger';
import { isNativeApp } from './env';

/**
 * Google 로그인.
 * 
 * - 환경에 관계없이 signInWithPopup 사용.
 * - signInWithRedirect는 브라우저 보안 정책(서드파티 쿠키 차단)으로 인해
 *   로그인 창이 뜨지 않고 튕기는 현상이 있어 팝업 방식으로 통일합니다.
 * - firebase.json 및 vite.config.ts에 COOP: same-origin-allow-popups 설정을 추가하여 팝업 차단을 해결합니다.
 */
export const signInWithGoogle = async () => {
    try {
        if (isNativeApp()) {
            console.info('[Auth] Google 로그인 - Native Capacitor 시도');
            const { FirebaseAuthentication } = await import('@capacitor-firebase/authentication');
            const result = await FirebaseAuthentication.signInWithGoogle();
            return result.user;
        } else {
            console.info('[Auth] Google 로그인 - signInWithPopup 시도');
            await signInWithPopup(auth, googleProvider);
        }
    } catch (error) {
        const authErr = error as AuthError;
        logger.error('Google 로그인 실패:', authErr?.code, authErr?.message, error);
        
        throw error;
    }
};

/**
 * Redirect 로그인 복귀 시 결과 처리.
 * onAuthStateChanged가 자동으로 user를 감지하므로,
 * 이 함수는 에러 처리 목적으로만 호출한다.
 */
export const handleRedirectResult = async () => {
    try {
        const result = await getRedirectResult(auth);
        return result?.user ?? null;
    } catch (error) {
        // redirect 인증을 사용하지 않은 환경에서 getRedirectResult 호출 시
        // Firebase 내부에서 발생하는 정상적인 assertion — 무시해도 안전
        const errMsg = (error as Error)?.message;
        if (errMsg?.includes('Pending promise was never set')) {
            return null;
        }
        const authErr = error as AuthError;
        logger.error('Redirect 로그인 결과 처리 실패:', authErr.code, authErr.message);
        throw error;
    }
};

export const logout = async () => {
    try {
        if (isNativeApp()) {
            console.info('[Auth] 로그아웃 - Native Capacitor 시도');
            const { FirebaseAuthentication } = await import('@capacitor-firebase/authentication');
            await FirebaseAuthentication.signOut();
        } else {
            await signOut(auth);
        }
    } catch (error) {
        logger.error('로그아웃 실패:', error);
        
        throw error;
    }
};
