import { signInWithPopup, signOut, getRedirectResult } from 'firebase/auth';
import type { AuthError } from 'firebase/auth';
import { terminate, clearIndexedDbPersistence } from 'firebase/firestore';
import { auth, db, googleProvider } from './firebase';
import { clearAllMonths } from './monthCache';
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

/**
 * 이 브라우저에 남은 기관 데이터를 지운다 — 로그아웃 직후 호출.
 *
 * Firestore 는 읽은 문서를 IndexedDB 에 보관하고(persistentLocalCache), 월별 활동 캐시와 Storage 이미지
 * 캐시도 따로 남는다. 로그아웃이 로그인 상태만 끊으면 공용 PC 에서 다음 사람이 개발자 도구로 이용자의
 * 이름·생년월일·장애유형·특이사항을 계정 없이 읽을 수 있었다(2026-12 보안 점검).
 *
 * terminate 뒤의 Firestore 인스턴스는 다시 쓸 수 없으므로 끝에 로그인 화면으로 새로 이동한다.
 * 다른 탭이 같은 저장소를 열고 있으면 Firestore 저장소 삭제는 실패할 수 있다 — 로그아웃은 막지 않는다.
 */
async function clearLocalUserData(): Promise<void> {
    await clearAllMonths();
    try {
        if (typeof caches !== 'undefined') await caches.delete('firebase-storage');
    } catch (err) {
        logger.warn('[Auth] 이미지 캐시 삭제 실패:', err);
    }
    try {
        await terminate(db);
        await clearIndexedDbPersistence(db);
    } catch (err) {
        logger.warn('[Auth] Firestore 로컬 저장소 삭제 실패:', err);
    }
}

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
    await clearLocalUserData();
    // terminate 한 Firestore 인스턴스로는 화면이 동작하지 않는다 — 새로 불러온다.
    window.location.assign('/login');
};
