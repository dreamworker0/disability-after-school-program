// 서비스 워커 강제 퍼지 (PURGE_VER을 바꾸면 재실행)
(function () {
    var PURGE_KEY = 'sw_purge_v';
    var PURGE_VER = '4';
    if (localStorage.getItem(PURGE_KEY) === PURGE_VER) return;
    if ('serviceWorker' in navigator) {
        navigator.serviceWorker.getRegistrations().then(function (regs) {
            regs.forEach(function (r) { r.unregister(); });
        });
    }
    if ('caches' in window) {
        caches.keys().then(function (names) {
            names.forEach(function (n) { caches.delete(n); });
        });
    }
    // IndexedDB 선별 삭제 — Firestore/Firebase 오프라인 캐시는 보존
    if (indexedDB && indexedDB.databases) {
        indexedDB.databases().then(function (dbs) {
            dbs.forEach(function (d) {
                if (d.name &&
                    d.name.indexOf('firestore') === -1 &&
                    d.name.indexOf('firebase') === -1) {
                    indexedDB.deleteDatabase(d.name);
                }
            });
        });
    }
    localStorage.setItem(PURGE_KEY, PURGE_VER);
    // SW가 이 페이지를 제어할 때만 새로고침한다. 제어받지 않는 페이지(첫 방문·새 브라우저
    // 프로필)는 이미 네트워크에서 받은 최신본이라 리로드가 불필요하고, 무조건 리로드하면
    // 첫 화면이 1초 뒤 한 번 더 깜빡이며 E2E 테스트의 evaluate/goto를 끊는다(2026-10 CI 플레이크).
    if ('serviceWorker' in navigator && navigator.serviceWorker.controller) {
        setTimeout(function () { location.reload(); }, 1000);
    }
})();
