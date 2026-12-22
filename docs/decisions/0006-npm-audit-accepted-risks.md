# ADR-0006: npm audit 잔여 취약점 — 수용 근거와 숫자 해석

- **상태**: 부채 (미해결, 의식적으로 안고 감)
- **날짜**: 기록 2026-07-30

## 맥락

`npm run audit`(= `scripts/security-audit.ts`, 내부적으로 `npm audit`)이 High 취약점을 보고한다.
2026-07-30에 루트·`functions` 양쪽에 `npm audit fix`(비파괴, 잠금파일만 변경)를 적용해 **실제 권고 6종을 제거**했다:

| 제거된 권고 | 성격 |
|---|---|
| `postcss` (GHSA-r28c-9q8g-f849) | 빌드 시점 경로 순회 |
| `svgo` (GHSA-2p49-hgcm-8545) | 빌드 시점 스크립트 잔존 |
| `js-yaml` (GHSA-52cp-r559-cp3m) | 개발 도구 DoS |
| `fast-uri` (GHSA-v2hh-gcrm-f6hx, GHSA-4c8g-83qw-93j6) | ajv 전이 |
| `tar` (GHSA-r292-9mhp-454m) | 개발 도구 DoS |
| `protobufjs` (GHSA-j3f2-48v5-ccww) | google-gax 전이 |
| `body-parser` (GHSA-v422-hmwv-36x6, functions) | express 전이 |

`functions`의 High는 **0건**이 되었다.

## ⚠️ 숫자 해석 — High 8 → 19는 악화가 아니다

`audit fix` 이후 프론트엔드 High 카운트가 **8에서 19로 올라간다.** 이는 회귀가 아니라 계수 방식 때문이다.
남은 `brace-expansion` 사본이 "`--force` 필요" 등급으로 재분류되면서, npm이 그 **조상 패키지들을 각각
한 건으로 계수**한다(`glob`, `minimatch`, `rimraf`, `archiver`, `archiver-utils`, `zip-stream`,
`readdir-glob`, `ejs`, `jake`, `filelist`, `exceljs`, `workbox-build`, `vite-plugin-pwa`,
`google-gax`, `eslint-plugin-jsx-a11y`, `@trickfilm400/rollup-plugin-off-main-thread`).

**고유 권고는 3종**이다: `brace-expansion`, `react-router`, `valibot`.
숫자 대신 고유 권고 목록으로 판단할 것:

```bash
npm audit --json | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>console.log(Object.keys(JSON.parse(s).vulnerabilities).join('\n')))"
```

## 수용하는 잔여 권고

### 1. `brace-expansion` (High) — override 불가

- 패치판은 `5.0.8`이나, 남은 사본은 `1.1.17`·`2.1.3`이고 전부 개발·빌드 도구의 전이 의존성이다.
  프로덕션 번들과 Functions 런타임에는 들어가지 않는다.
- **`overrides`로 5.0.8 강제는 금지.** 5.x에서 CJS export가 함수 → `{ expand }` 객체로 바뀌는
  메이저 API 변경이 있었다(2026-07-30 실측):
  ```
  node -e "const m=require('brace-expansion'); m('a{b,c}d')"  // TypeError: m is not a function
  ```
  `minimatch@3` 계열이 `require('brace-expansion')`를 함수로 호출하므로, 강제 통일하면 globbing이
  런타임에 깨진다. 상위 패키지들이 5.0.8을 채택할 때까지 기다린다.
- 취약점 성격은 glob 패턴 확장 DoS — 공격자가 우리 빌드 도구에 패턴을 주입할 수 있어야 성립한다.

### 2. `react-router` / `react-router-dom` 7.18.1 (High) — 해당 없음

- 권고: *RSC Mode CSRF Bypass* (GHSA-qwww-vcr4-c8h2), 영향 범위 `7.12.0 – 8.2.0`.
- 이 앱은 `BrowserRouter` 기반 **순수 클라이언트 SPA**로 RSC를 쓰지 않는다
  (`matchRSCServerRequest` 등 RSC API 사용 0건). 취약 코드 경로가 실행되지 않는다.
  쓰기는 전부 Firebase SDK + `firestore.rules`를 지나므로 라우터 경유 CSRF 모델도 성립하지 않는다.
- **패치 업그레이드 경로가 없다.** 최신 7.x인 `7.18.2`도 영향 범위 안이고, 범위를 벗어난 것은 `8.3.0`
  (메이저 마이그레이션)뿐이다. `npm audit fix --force`는 업그레이드가 아니라 **`7.11.0`으로 다운그레이드**를
  제안하며, 7개 마이너를 되돌리는 회귀 위험이 패치 이득보다 크다.

### 3. `ts-deepmerge` / `firebase-functions-test` (Moderate)

`--force` 적용 시 `firebase-functions-test@0.3.3`으로 **다운그레이드**된다. 테스트 전용이라 방치가 낫다.
(`valibot` / `@storybook/*` 는 2026-12-22 Storybook 을 제거하면서 함께 사라졌다.)

- **`ts-deepmerge`를 `overrides`로 8.0.0 강제하는 것도 금지**(2026-10-23 확인). 최신 `firebase-functions-test@3.5.0`도
  `ts-deepmerge@^2.0.1`을 고정하고 `lib/cloudevent/generate.js`에서 `require('ts-deepmerge').default(...)`를 호출하는데,
  8.0.0의 CJS는 `default` 없이 `merge`만 내보낸다. v2 트리거에 이벤트 부분값을 넘기는 테스트
  (`setCustomClaims.test.ts`의 `wrapped({ data: { after } })`)가 `default is not a function`으로 깨진다.
  취약점은 병합 대상에 공격자 객체가 들어와야 하는 DoS인데, 입력은 우리 테스트 픽스처뿐이다.

### 4. `sprintf-js` (functions, Moderate) — 철회된 권고

- Dependabot이 `functions/package-lock.json`의 `sprintf-js@1.0.3`(`argparse@1` 전이, 개발 전용)을 경고하지만,
  권고 자체가 **철회(Withdrawn Advisory)** 되었고 패치판도 없다. 조치 대상이 아니다.

## 해소한 권고

### `@grpc/grpc-js` (High 2·Low 2) — `overrides`로 1.14.5 이상 강제 (2026-10-23)

- 권고: `getAuthContext`가 검증되지 않은 인증서를 검증된 것처럼 반환(High), 메서드 핸들러 오류 메시지가
  클라이언트로 전달됨(Low). 패치판은 `1.13.6`·`1.14.5`.
- 남은 사본은 `firebase` → `@firebase/firestore@4.18.0`이 `~1.9.0`으로 고정한 `1.9.16`과, `firebase-admin` →
  `google-gax`의 `1.14.4`였다. 최신 `@firebase/firestore@4.19.0`도 `~1.9.0`이라 상위 갱신으로는 풀리지 않는다.
- 루트 `package.json`의 `overrides`에 `"@grpc/grpc-js": "^1.14.5"`를 두어 모든 사본을 `1.14.6`으로 통일했다.
  브라우저 번들의 Firestore는 WebChannel을 쓰므로 grpc-js를 싣지 않고, Node에서 도는 곳(Rules 테스트의
  `@firebase/rules-unit-testing`, 관리 스크립트의 `firebase-admin`)만 영향을 받는다. Rules 에뮬레이터 테스트
  227건이 통과해 1.9 → 1.14 교체로 Firestore Node 클라이언트가 깨지지 않음을 확인했다.
- 재검토: `@firebase/firestore`가 grpc-js 범위를 `1.13.6` 이상으로 올리면 이 override를 지운다.

## 재검토 조건

- 상위 패키지가 `brace-expansion@5.0.8`을 채택하면 → `npm audit fix`로 정리.
- react-router 7.x에 패치판이 나오거나 v8 마이그레이션을 진행하게 되면 → 그때 해소.
- Dependabot PR(주기적 묶음 업데이트)이 상당 부분을 자동 정리한다.

## 참고

`npm run audit`은 **Critical에서만 exit 1**이고 High는 경고다
([scripts/security-audit.ts](../../scripts/security-audit.ts) 하단). 그래서 pre-push·배포가 막히지 않는다.
Critical이 뜨면 즉시 조치 대상이다.

## 2026-12-22 추가 — `plist` 는 override 로 해소

`plist` <5.0.1(High, 바이너리 plist 파서의 무한 재귀)은 `@capacitor/cli`(직접·`native-run`·`xcode` → `simple-plist`)가
3.x 를 요구해 `npm audit fix` 로 풀리지 않는다. `package.json` `overrides` 에 `"plist": "^5.2.2"` 를 둔다.

- 5.x 는 ESM 전용이지만 Node 24 의 `require(esm)` 으로 읽힌다. Capacitor CLI·`simple-plist` 가 부르는 방식으로
  `ios/App/App/Info.plist` 를 읽고 쓰는 것과 `npm run build`(`npx cap copy` 포함)를 확인했다. iOS 기기 실행(`cap run ios`)은 확인하지 않았다.
- 해제 조건: `@capacitor/cli`·`native-run`·`simple-plist` 가 `plist` 5 이상을 직접 요구하면 override 를 지운다.
