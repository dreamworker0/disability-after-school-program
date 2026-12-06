/// <reference lib="webworker" />
declare let self: ServiceWorkerGlobalScope;

import { precacheAndRoute, cleanupOutdatedCaches, createHandlerBoundToURL } from 'workbox-precaching';
import { registerRoute, NavigationRoute } from 'workbox-routing';
import { CacheFirst, StaleWhileRevalidate } from 'workbox-strategies';
import { ExpirationPlugin } from 'workbox-expiration';

// Navigation Preload 비활성화
// 이전 버전의 SW에서 활성화된 navigation preload가 브라우저에 남아있으면
// "preloadResponse settled before respondWith" 경고가 발생합니다.
// 명시적으로 disable하여 완전히 해제합니다.
self.addEventListener('activate', (event) => {
    event.waitUntil(
        (async () => {
            if (self.registration.navigationPreload) {
                await self.registration.navigationPreload.disable();
            }
        })()
    );
});

// 1. 기존 캐시 정리 및 정적 파일 프리캐싱
cleanupOutdatedCaches();
precacheAndRoute(self.__WB_MANIFEST || []);

// 2. 라우팅 폴백 설정 (Single Page App 지원)
// /__/auth/ 경로(Firebase Auth 리다이렉트 등)는 캐시에서 제외합니다.
try {
    const handler = createHandlerBoundToURL('/index.html');
    const navigationRoute = new NavigationRoute(handler, {
        denylist: [/^\/__\/auth\//],
    });
    registerRoute(navigationRoute);
} catch (e) {
    console.log('[SW] PWA 네비게이션 폴백 설정 에러 (개발 환경 등):', e);
}

// 3. 런타임 캐싱 (Google Fonts, Firebase Storage)
// Google Fonts 캐싱
registerRoute(
    /^https:\/\/fonts\.(?:gstatic|googleapis)\.com\/.*/i,
    new CacheFirst({
        cacheName: 'google-fonts',
        plugins: [
            new ExpirationPlugin({ maxEntries: 10, maxAgeSeconds: 60 * 60 * 24 * 365 }),
        ],
    })
);

// Pretendard 웹폰트 (index.html 이 cdn.jsdelivr.net 에서 불러오는 실제 본문 폰트)
// 위 Google Fonts 규칙만 있고 이 규칙이 없어, 오프라인에서는 본문이 시스템 폰트로 바뀌었다.
// 버전 고정 URL(pretendard@v1.3.9)이라 CacheFirst 로 충분하다. 동적 서브셋이라 파일 수가 많다.
registerRoute(
    /^https:\/\/cdn\.jsdelivr\.net\/gh\/orioncactus\/pretendard@.*/i,
    new CacheFirst({
        cacheName: 'pretendard-font',
        plugins: [
            new ExpirationPlugin({ maxEntries: 150, maxAgeSeconds: 60 * 60 * 24 * 365, purgeOnQuotaError: true }),
        ],
    })
);

// Firebase Storage 캐싱 (영수증 사진, 증빙 자료 등)
registerRoute(
    /^https:\/\/firebasestorage\.googleapis\.com\/.*/i,
    new StaleWhileRevalidate({
        cacheName: 'firebase-storage',
        plugins: [
            new ExpirationPlugin({ maxEntries: 50, maxAgeSeconds: 60 * 60 * 24 * 7 }),
        ],
    })
);

// 지도(Tile) 이미지 캐싱 제한 적용
// Leaflet 지도 조각 이미지가 디바이스 용량을 무한정 잡아먹지 않도록 제한합니다.
registerRoute(
    /^https:\/\/[a-c]\.tile\.openstreetmap\.org\/.*/i,
    new StaleWhileRevalidate({
        cacheName: 'map-tiles-cache',
        plugins: [
            new ExpirationPlugin({ 
                maxEntries: 200, 
                maxAgeSeconds: 60 * 60 * 24 * 15, // 15일 보관
                purgeOnQuotaError: true // 용량 부족시 우선 삭제
            }),
        ],
    })
);

// 무거운 on-demand 청크(PDF/엑셀/차트/엑셀파서/이미지압축)는 precache 대신 런타임 캐싱한다.
// (vite.config.js의 globIgnores로 precache에서 제외됨) 첫 사용 시 네트워크에서 받아 캐시하고
// 이후 오프라인에서도 재사용 — 초기 SW 설치 다운로드 용량(모바일/종량제)을 크게 줄인다.
// 바우처 엑셀 파서는 Web Worker 라 destination 이 'worker' 다.
registerRoute(
    ({ url, request }) =>
        (request.destination === 'script' || request.destination === 'worker') &&
        url.origin === self.location.origin &&
        /\/assets\/(pdf|excel|recharts|xlsx|image|voucherParser\.worker)-[^/]+\.js$/.test(url.pathname),
    new StaleWhileRevalidate({
        cacheName: 'heavy-chunks',
        plugins: [
            new ExpirationPlugin({ maxEntries: 20, maxAgeSeconds: 60 * 60 * 24 * 30, purgeOnQuotaError: true }),
        ],
    })
);

// 4. 업데이트 시 새 워커 활성화 메세지 처리
self.addEventListener('message', (event) => {
    if (event.data && event.data.type === 'SKIP_WAITING') {
        self.skipWaiting();
    }
});

// 6. 알림 클릭 이벤트 처리 (Notification Click)
self.addEventListener('notificationclick', (event: NotificationEvent) => {
    event.notification.close();
    
    // click_action 은 알림 페이로드(외부 입력)에서 오므로 same-origin 만 허용 —
    // 외부 URL 로의 오픈 리다이렉트(피싱) 차단
    const urlToOpen = (() => {
        const raw = event.notification.data?.click_action;
        if (typeof raw !== 'string' || raw === '') return '/';
        try {
            const url = new URL(raw, self.location.origin);
            if (url.origin === self.location.origin) return url.toString();
        } catch {
            // 파싱 불가한 URL 은 기본 경로로 폴백
        }
        return '/';
    })();

    event.waitUntil(
        self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windowClients) => {
            // 이미 열려있는 창이 있다면 포커스하고 URL을 이동
            for (let i = 0; i < windowClients.length; i++) {
                const client = windowClients[i];
                if (client.url && 'focus' in client) {
                    if (client.url !== urlToOpen && 'navigate' in client) {
                        client.navigate(urlToOpen);
                    }
                    return client.focus();
                }
            }
            // 열려있는 창이 없으면 새 창 열기
            if (self.clients.openWindow) {
                return self.clients.openWindow(urlToOpen);
            }
        })
    );
});
