---
name: "add-pwa-feature"
description: "서비스워커/프리캐시/오프라인 UX/설치·업데이트 프롬프트 등 PWA 관련 기능을 추가·수정할 때 사용하는 패턴 가이드. 과거 SW 장애(R2)·오프라인 큐 제거(R9) 지뢰를 반드시 대조한다"
---

# PWA 기능 추가 스킬

이 앱은 현장(복지관 외부·지하 등) 사용이 많아 오프라인/저속 네트워크 대응이 핵심이다. 단, **PWA 영역은 과거 실제 장애 2건(R2 프리캐시 중복, R9 자체 오프라인 큐)의 진원지**이므로, 코드를 만지기 전에 이 문서와 [do-not-reintroduce](../../rules/do-not-reintroduce.md)를 먼저 대조한다.

> ⛔ **자체 오프라인 쓰기 큐(IndexedDB/dexie.js 초안 포함) 금지 — R9.** 과거의 자체 큐(`offlineSync.ts` 등)는 실사용 경로가 없어 2026-06-06 제거됐다. "오프라인에서도 저장되게 해줘" 요청의 정답은 큐 신설이 아니라 §3의 기존 3종 세트(네이티브 퍼시스턴스 + OfflineBanner + `useRetry`)다.

---

## 1. 이 저장소의 SW/PWA 구성이 실제로 흐르는 방식

서비스워커는 **2개**이고 생성 경로가 서로 다르다:

| SW | 소스 | 생성 방식 |
|---|---|---|
| 앱 SW (`dist/sw.js`) | `src/sw.ts` (Workbox) | `vite-plugin-pwa`의 `injectManifest` 전략 — 빌드 시 `src/sw.ts`를 컴파일하고 `self.__WB_MANIFEST`에 프리캐시 목록 주입 |
| FCM SW (`public/firebase-messaging-sw.js`) | `public/firebase-messaging-sw.template.js` | `prebuild`(= `tsx scripts/generate-sw-config.ts`)가 `.env`의 `VITE_FIREBASE_*` 값을 템플릿에 치환해 생성 |

- **FCM SW를 고칠 때는 템플릿을 수정한다.** `public/firebase-messaging-sw.js`는 빌드 산출물이라 직접 고쳐도 다음 빌드에서 덮어써진다.
- 앱 SW 설정(`vite.config.js`의 `VitePWA` 블록): `registerType: 'autoUpdate'`, `manifest: false`(→ `public/manifest.json`을 직접 사용), `strategies: 'injectManifest'`.
- 프리캐시 대상은 `injectManifest.globPatterns`(js/css/html/svg/png/woff2/webp). 특정 화면에서만 쓰는 무거운 청크(`excel-*`, `recharts-*`, `xlsx-*`, `image-*`)는 `globIgnores`로 프리캐시에서 빼고 `src/sw.ts`의 런타임 캐싱에 맡긴다 (초기 SW 설치 용량 최적화).
- `src/sw.ts`가 담당하는 것: 프리캐시(`precacheAndRoute`) + SPA 네비게이션 폴백(`/__/auth/` denylist) + 런타임 캐싱(Pretendard·Google Fonts `CacheFirst`, Firebase Storage `StaleWhileRevalidate`, 무거운 청크·바우처 파서 워커) + navigation preload 비활성화.
- **SW 등록은 로그인 후에만** 일어난다 — `registerSW`는 `appEntry`가 마운트하는 `UpdatePrompt`에만 있고, 비로그인 경량 진입점(`lightEntry`)은 등록하지 않는다. 처음 온 비로그인 방문자가 앱 전체를 프리캐시하지 않게 하려는 의도된 결정이다(2026-11). 랜딩에 등록 코드를 추가하지 말 것.

## 2. ⛔ R2 지뢰 — 프리캐시 중복 리비전 (2026-06-12 장애)

`vite-plugin-pwa`의 **`includeAssets` 옵션은 재도입 금지**다 (`vite.config.js` 41행 주석 참고). `globPatterns`가 이미 svg·png를 프리캐시하는데 `includeAssets`까지 켜면, 이미지 최적화 플러그인(`ViteImageOptimizer`)이 dist 파일을 재작성할 때 **같은 URL이 서로 다른 리비전으로 이중 등록**되어 SW가 `add-to-cache-list-conflicting-entries`로 죽는다. 2026-06-12에 실제로 전 사용자 SW 평가 실패 장애를 일으켰다.

**빌드 후처리 플러그인(이미지 변환·파일 재작성류)을 새로 추가했다면** 반드시 빌드 후 `dist/sw.js`의 프리캐시 목록에서 중복 URL을 검사한다:

```bash
npm run build
# 중복 URL 검사 — 출력이 없어야 정상 (minify 여부에 따라 url:" / "url":" 둘 다 검사)
grep -oE '"?url"?:"[^"]*"' dist/sw.js | sort | uniq -d
```

## 3. 오프라인 UX — 이미 있는 3종 세트를 조합한다 (새로 만들지 않는다)

쓰기 큐·동기화 로직을 새로 설계하지 말 것. 이 저장소의 오프라인 처리는 다음 세 층으로 끝난다:

1. **Firestore 네이티브 오프라인 퍼시스턴스** — `src/lib/firebase.ts`에서 `persistentLocalCache`(25MB 제한 + `persistentMultipleTabManager`)로 초기화. IndexedDB 사용 불가 기기는 `memoryLocalCache`로 자동 폴백. 오프라인 중의 쓰기는 SDK가 큐잉했다가 재연결 시 자동 반영한다.
   (같은 파일의 `experimentalAutoDetectLongPolling: true`는 자동 감지다 — **강제 롱 폴링은 R3 금지**.)
2. **전역 상태 표시** — `src/components/common/OfflineBanner.tsx`(상단 고정 배너 + 재연결 안내), `src/components/common/NetworkStatusManager.tsx`(온/오프라인 전환 토스트). 화면별 상태가 따로 필요하면 `navigator.onLine` + `online`/`offline` 이벤트 훅을 `src/hooks/`에 작성한다.
3. **재시도** — 네트워크 실패 가능성이 있는 비동기 호출은 `useRetry().runWithRetry(key, asyncFn, opts)`로 감싼다 (`src/hooks/useRetry.ts` — 재시도 토스트/백오프/타임아웃 내장).

동시편집 충돌 가드(`expectedUpdatedAt`)를 포함한 상세 원칙은 [offline-first 룰](../../rules/offline-first.md) 참고.

## 4. 설치·업데이트 프롬프트

- **설치**: `beforeinstallprompt`는 `src/main.tsx`가 전역 캡처하고, `src/components/common/InstallPrompt.tsx`가 커스텀 설치 UI를 띄운다. 매니페스트는 `public/manifest.json`을 직접 관리한다 (플러그인 생성 아님).
- **업데이트**: `src/components/common/UpdatePrompt.tsx`가 `virtual:pwa-register`의 `registerSW`를 사용 — `onNeedRefresh`에서 `updateSW(true)`로 자동 적용(iOS Safari 실패 시 `location.reload()` 폴백), 10분 간격 + 탭 복귀 시 `registration.update()`로 새 버전 체크. 업데이트 UX를 바꿀 때 이 컴포넌트를 수정하면 되고, 등록 로직을 다른 곳에 중복 작성하지 않는다.

## 5. 체크리스트

- [ ] [do-not-reintroduce](../../rules/do-not-reintroduce.md) 대조 — 특히 R2(`includeAssets`), R3(강제 롱 폴링), R9(자체 오프라인 큐)
- [ ] 오프라인 쓰기는 네이티브 퍼시스턴스에 위임 — IndexedDB/dexie 큐 초안을 만들지 않았는가
- [ ] FCM SW 변경은 `public/firebase-messaging-sw.template.js`에 (생성본 직접 수정 금지)
- [ ] 무거운 신규 청크는 `globIgnores` + `src/sw.ts` 런타임 캐싱 검토 (프리캐시 비대 방지)
- [ ] 빌드 후처리 플러그인을 추가했다면 `dist/sw.js` 중복 프리캐시 검사 (§2)
- [ ] 네트워크 실패 경로에 `useRetry().runWithRetry` 적용, UI는 OfflineBanner/토스트로 표시
- [ ] `e2e/offline-pwa.spec.ts` 등 관련 E2E가 깨지지 않는지 확인
