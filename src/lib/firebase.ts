import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider, browserLocalPersistence, setPersistence, connectAuthEmulator, signInWithEmailAndPassword, signOut } from 'firebase/auth';
import { initializeFirestore, persistentLocalCache, persistentMultipleTabManager, memoryLocalCache, getFirestore, clearIndexedDbPersistence, connectFirestoreEmulator, doc as fsDoc, getDoc as fsGetDoc } from 'firebase/firestore';
import { getStorage, connectStorageEmulator } from 'firebase/storage';
import { getFunctions, connectFunctionsEmulator } from 'firebase/functions';
import { initializeAppCheck, ReCaptchaV3Provider, CustomProvider } from 'firebase/app-check';
// firebase/analytics, firebase/messaging은 동적 import (번들 최적화)
import { logger } from './logger';

// === E2E 에뮬레이터 모드 ===
// playwright.emulator.config.ts 의 dev 서버에서만 'true' — 프로덕션 빌드에서는
// 조건이 상수 false 가 되어 에뮬레이터 연결 코드 전체가 번들에서 제거된다.
const USE_EMULATORS = import.meta.env.VITE_USE_EMULATORS === 'true';

// === App Check 디버그 토큰 (반드시 initializeApp 이전에 선언해야 함) ===
// DEV 환경에서 VITE_APPCHECK_DEBUG_TOKEN이 설정되어 있으면 해당 UUID를 디버그 토큰으로 사용.
// 이 UUID는 Firebase Console > App Check > 앱 > 디버그 토큰에 등록되어야 함.
if (import.meta.env.DEV) {
    const debugToken = import.meta.env.VITE_APPCHECK_DEBUG_TOKEN;
    if (debugToken) {
        // @ts-expect-error Firebase App Check 디버그 토큰 글로벌 설정 (공식 지원 방식)
        self.FIREBASE_APPCHECK_DEBUG_TOKEN = debugToken;
        // console.info('[AppCheck] 디버그 토큰 설정 완료:', debugToken);
    } else {
        // 토큰 미설정 시 Firebase SDK가 자동으로 UUID 생성 후 콘솔에 출력
        // @ts-expect-error FIREBASE_APPCHECK_DEBUG_TOKEN is implicitly typed
        self.FIREBASE_APPCHECK_DEBUG_TOKEN = true;
        // console.info('[AppCheck] 자동 디버그 토큰 모드 — 콘솔에 출력된 토큰을 Firebase Console에 등록하세요.');
    }
}

const firebaseConfig = {
    apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
    authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
    projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
    storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET,
    messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
    appId: import.meta.env.VITE_FIREBASE_APP_ID,
    measurementId: import.meta.env.VITE_FIREBASE_MEASUREMENT_ID,
};

const app = initializeApp(firebaseConfig);

// === Analytics 지연 초기화 (초기 번들에서 ~20KB 제외) ===
let _analytics: ReturnType<typeof import('firebase/analytics').getAnalytics> | null = null;
function initAnalyticsLazy() {
    if (typeof window === 'undefined') return;
    // measurementId 미설정(GA 미연동) 시 gtag/js?id=undefined 요청이 나가므로 초기화하지 않음
    if (!firebaseConfig.measurementId) return;
    import('firebase/analytics').then(({ getAnalytics, isSupported }) => {
        isSupported().then(supported => {
            if (supported) {
                _analytics = getAnalytics(app);
            }
        }).catch(() => {});
    }).catch(() => { /* Analytics 로드 실패 무시 */ });
}

// === App Check 동기 초기화 (Firestore 무한 로딩 방지) ===
// App Check를 지연 로딩할 경우 Firestore WebChannel이 프로바이더를 영원히 기다리는 현상이 발생하므로 즉시 초기화
// 에뮬레이터 모드에서는 App Check 자체를 건너뛴다 (에뮬레이터는 App Check를 검증하지 않음)
if (typeof window !== 'undefined' && !USE_EMULATORS) {
    if (import.meta.env.DEV) {
        // 디버그 토큰 모드에서는 SDK가 provider를 호출하지 않고 디버그 토큰을 교환하는데,
        // ReCaptchaV3Provider는 그래도 초기화 시점에 invisible reCAPTCHA 위젯을 무조건 로드한다.
        // 실행되지 않은 위젯은 'reCAPTCHA Timeout' 콘솔 에러를 계속 뱉고(구글 iframe 내부라
        // unhandledrejection으로 억제 불가), 따라서 DEV는 아무것도 로드하지 않는 CustomProvider를 쓴다.
        try {
            initializeAppCheck(app, {
                provider: new CustomProvider({
                    getToken: () => Promise.reject(new Error('AppCheck 디버그 토큰 모드 전용 — provider 미사용')),
                }),
                isTokenAutoRefreshEnabled: true,
            });
        } catch (err) {
            console.warn('[AppCheck] 초기화 실패:', err);
        }
    } else {
        const recaptchaSiteKey = import.meta.env.VITE_RECAPTCHA_V3_SITE_KEY;
        if (recaptchaSiteKey) {
            try {
                initializeAppCheck(app, {
                    provider: new ReCaptchaV3Provider(recaptchaSiteKey),
                    isTokenAutoRefreshEnabled: true,
                });
            } catch (err) {
                console.warn('[AppCheck] 초기화 실패:', err);
            }
        } else {
            console.warn('[AppCheck] VITE_RECAPTCHA_V3_SITE_KEY 미설정 — App Check 비활성화');
        }
    }
}

// 브라우저 유휴 시점에 Analytics 초기화 (메인 스레드 미차단)
const scheduleIdle = typeof requestIdleCallback === 'function'
    ? requestIdleCallback
    : (cb: () => void) => setTimeout(cb, 100);
scheduleIdle(() => {
    initAnalyticsLazy();
});

export const auth = getAuth(app);
// 에뮬레이터 연결은 어떤 인증 동작보다도 먼저 수행해야 한다
if (USE_EMULATORS && typeof window !== 'undefined') {
    connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
}
// iOS Safari ITP 대응: 명시적으로 local persistence 설정하여 세션 유지 보장
// useAuth에서 await하여 persistence 설정 완료 후 onAuthStateChanged 구독을 시작한다.
export const authReady = setPersistence(auth, browserLocalPersistence).catch((err) => {
    console.warn('[Auth] persistence 설정 실패:', err);
});

// IndexedDB / Firestore 비동기 에러 억제 (Sentry 노이즈 방지)
function isFirestorePersistenceError(msg: string) {
    if (!msg) return false;
    return (
        msg.includes('INTERNAL ASSERTION FAILED') ||
        msg.includes('QuotaExceededError') ||
        msg.includes('Encountered full disk') ||
        msg.includes('Failed to obtain exclusive access') ||
        msg.includes('Internal error opening backing store') ||
        msg.includes('indexedDB.open') ||
        (msg.includes('AbortError') && !msg.includes('fetch')) ||
        msg.includes('UnknownError') ||
        msg.includes("Cannot read properties of null (reading 'Te')") ||
        msg.includes('mutating the [[Prototype]]') ||
        msg.includes('A mutation operation was attempted on a database that did not allow mutations') ||
        msg.includes('The object can not be found here') ||
        msg.includes('The node to be removed is not a child of this node') ||
        msg.includes('BloomFilter') ||
        msg.includes('BloomFilterError')
    );
}

// QuotaExceeded 전용: 사용자가 저장공간을 확보하도록 1회만 안내
let quotaAlertShown = false;
function showQuotaAlert(msg: string) {
    if (quotaAlertShown) return;
    if (msg.includes('QuotaExceededError') || msg.includes('Encountered full disk')) {
        quotaAlertShown = true;
        // eslint-disable-next-line no-restricted-globals -- 비-React 모듈이라 useToast 사용 불가, 저장공간 부족 시 유일한 알림 수단
        alert('기기 저장공간이 부족합니다.\n불필요한 앱이나 파일을 삭제한 후 다시 시도해주세요.');
    }
}

function isCacheCorruptionError(msg: string) {
    if (!msg) return false;
    return (
        msg.includes('Failed to obtain exclusive access') ||
        msg.includes('Internal error opening backing store') ||
        msg.includes('A mutation operation was attempted on a database that did not allow mutations') ||
        msg.includes('BloomFilter') ||
        msg.includes('BloomFilterError') ||
        msg.includes('indexedDB.open')
    );
}

let isRecoveringCache = false;
async function attemptCacheRecovery() {
    if (isRecoveringCache || typeof window === 'undefined') return;
    isRecoveringCache = true;
    console.warn('[Firestore] 로컬 캐시 꼬임 감지. 자동 복구를 시작합니다.');
    try {
        if (typeof db !== 'undefined' && db) {
            await clearIndexedDbPersistence(db);
        }
        console.warn('[Firestore] 복구 완료. 페이지를 새로고침합니다.');
        if (!sessionStorage.getItem('firestore_recovered')) {
            sessionStorage.setItem('firestore_recovered', 'true');
            window.location.reload();
        } else {
            // eslint-disable-next-line no-restricted-globals
            alert('오프라인 데이터 로딩 중 지속적인 문제가 발생하고 있습니다.\n브라우저 방문 기록(캐시 및 쿠키)을 비운 후 다시 시도해주세요.');
            sessionStorage.removeItem('firestore_recovered');
        }
    } catch (err) {
        logger.error('[Firestore] 캐시 자동 복구 실패:', err);
        } finally {
        isRecoveringCache = false;
    }
}

if (typeof window !== 'undefined') {
    window.addEventListener('error', (event) => {
        const msg = event?.message || '';
        if (isFirestorePersistenceError(msg)) {
            console.warn('[Firestore] 지속성 에러 억제:', msg);
            if (isCacheCorruptionError(msg)) {
                attemptCacheRecovery();
            } else {
                showQuotaAlert(msg);
            }
            event.preventDefault();
            return true;
        }
    });
    window.addEventListener('unhandledrejection', (event) => {
        const msg = event?.reason?.message || String(event?.reason || '');
        if (isFirestorePersistenceError(msg)) {
            console.warn('[Firestore] 지속성 에러 억제:', msg);
            if (isCacheCorruptionError(msg)) {
                attemptCacheRecovery();
            } else {
                showQuotaAlert(msg);
            }
            event.preventDefault();
        }
        // permission-denied 에러는 useAuth의 onSnapshot에서 재시도/로그아웃으로
        // 이미 처리되므로 unhandledrejection으로 Sentry에 중복 리포트되지 않도록 억제
        if (event?.reason?.code === 'permission-denied' || msg.includes('Missing or insufficient permissions')) {
            console.warn('[Firestore] 권한 에러 억제 (앱 로직에서 처리됨):', msg);
            event.preventDefault();
        }
        // App Check reCAPTCHA 타임아웃 (구형 브라우저·느린 네트워크 환경 이슈, 앱 버그 아님)
        if (/reCAPTCHA.*(Timeout|timeout)/.test(msg)) {
            console.warn('[AppCheck] reCAPTCHA 타임아웃 억제:', msg);
            event.preventDefault();
        }
    });
}

// IndexedDB 가용성 사전 검사 (프라이빗 모드, 비정상 스토리지 등 감지)
async function checkIndexedDBAvailability() {
    if (typeof window === 'undefined' || !window.indexedDB) return false;
    try {
        const testRequest = window.indexedDB.open('__idb_test__');
        return await new Promise((resolve) => {
            testRequest.onsuccess = () => {
                testRequest.result.close();
                window.indexedDB.deleteDatabase('__idb_test__');
                resolve(true);
            };
            testRequest.onerror = () => resolve(false);
            // 일부 환경에서는 onblocked가 발생
            testRequest.onblocked = () => resolve(false);
            // 타임아웃 (2초 이내 응답 없으면 불가 판정)
            setTimeout(() => resolve(false), 2000);
        });
    } catch {
        return false;
    }
}

// Firestore 초기화 (동기 시도 후 비동기 IndexedDB 검사 필요 시 재초기화)
let db: ReturnType<typeof getFirestore>;

function initFirestoreSync() {
    try {
        if (typeof window === 'undefined' || USE_EMULATORS) {
            // 에뮬레이터 모드: 테스트 간 IndexedDB 캐시 오염을 막기 위해 메모리 캐시 사용
            return initializeFirestore(app, { localCache: memoryLocalCache(), experimentalAutoDetectLongPolling: true });
        }
        return initializeFirestore(app, {
            localCache: persistentLocalCache({
                cacheSizeBytes: 25 * 1024 * 1024, // 25MB 제한 (저사양 기기 QuotaExceeded 예방)
                tabManager: persistentMultipleTabManager(),
            }),
            // 프록시·방화벽 등 WebChannel 스트리밍이 막힌 환경에서만 자동으로 롱 폴링 전환.
            // (강제 롱 폴링은 모든 사용자의 쿼리 지연을 키우므로 사용하지 않는다)
            experimentalAutoDetectLongPolling: true,
        });
    } catch (err) {
        const errObj = err as { message?: string; code?: string };
        const errMsg = errObj?.message || '';
        if (errObj?.code === 'failed-precondition' || errMsg.includes('already initialized')) {
            return getFirestore(app);
        }
        console.warn('[Firestore] persistent 초기화 실패, memoryLocalCache 대체:', err);
        try {
            return initializeFirestore(app, { localCache: memoryLocalCache(), experimentalAutoDetectLongPolling: true });
        } catch {
            try { return getFirestore(app); } catch { return null; }
        }
    }
}

// 1단계: 동기적으로 먼저 초기화 (페이지 로드 즉시 사용 가능)
db = initFirestoreSync()!;

if (USE_EMULATORS && typeof window !== 'undefined' && db) {
    connectFirestoreEmulator(db, '127.0.0.1', 8080);
}

// 2단계: 비동기로 IndexedDB 검사 후 사용 불가 시 memoryLocalCache로 재초기화
// (에뮬레이터 모드는 이미 메모리 캐시이므로 재초기화 불필요 — 재초기화하면 에뮬레이터 연결이 풀린다)
checkIndexedDBAvailability().then((available) => {
    if (!available && db && !USE_EMULATORS) {
        if (typeof window !== 'undefined') {
            console.warn('[Firestore] IndexedDB 사용 불가 → memoryLocalCache로 재초기화');
        }
        try {
            db = initializeFirestore(app, { localCache: memoryLocalCache(), experimentalAutoDetectLongPolling: true });
        } catch {
            // 이미 초기화된 경우 기존 인스턴스 유지 (에러를 글로벌 핸들러에서 억제)
            db = getFirestore(app);
        }
    }
    return db;
});

export { db };
export const storage = getStorage(app);
export const googleProvider = new GoogleAuthProvider();
export const firebaseFunctions = getFunctions(app, 'asia-northeast3');

// === E2E 에뮬레이터 연결 (storage/functions) + 테스트 전용 로그인 헬퍼 ===
// 어떤 서비스도 운영 백엔드에 닿지 않도록 전부 로컬 에뮬레이터로 돌린다.
// window.__E2E__ 는 Playwright 테스트가 Google 팝업 없이 시드 계정으로
// 로그인하기 위한 우회 경로 — 프로덕션 빌드에서는 코드 자체가 제거된다.
if (USE_EMULATORS && typeof window !== 'undefined') {
    connectStorageEmulator(storage, '127.0.0.1', 9199);
    connectFunctionsEmulator(firebaseFunctions, '127.0.0.1', 5001);

    // 정적 import 사용 — 동적 import('firebase/auth')는 Vite dev 서버가 신규 의존성으로
    // 재최적화하며 테스트 도중 페이지를 강제 리로드시켜 E2E 가 불안정해진다.
    (window as unknown as Record<string, unknown>).__E2E__ = {
        signIn: (email: string, password: string) => signInWithEmailAndPassword(auth, email, password),
        signOut: () => signOut(auth),
        // 테스트 전용: firestore.rules read 인가를 직접 검증한다(allow/deny).
        readDoc: async (path: string) => {
            try {
                const snap = await fsGetDoc(fsDoc(db, path));
                return { ok: true, exists: snap.exists() };
            } catch (e: unknown) {
                const code = (e as { code?: string })?.code ?? String(e);
                return { ok: false, code };
            }
        },
    };
}

// FCM은 브라우저 지원 시에만 초기화 (동적 import로 번들 최적화)
let _messaging: ReturnType<typeof import('firebase/messaging').getMessaging> | null = null;
let _messagingInit = false;

export async function getMessagingInstance() {
    if (_messagingInit) return _messaging;
    _messagingInit = true;
    try {
        const { getMessaging, isSupported } = await import('firebase/messaging');
        const supported = await isSupported();
        _messaging = supported ? getMessaging(app) : null;
    } catch {
        _messaging = null;
    }
    return _messaging;
}

export function getAnalyticsInstance() { return _analytics; }
export default app;
