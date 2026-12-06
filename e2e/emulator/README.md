# 에뮬레이터 기반 E2E (Emulator Auth)

Firebase **Auth/Firestore 에뮬레이터**로 실제 인증 파이프라인(로그인 → Custom Claims → `firestore.rules` → AuthGuard 라우팅 → 실데이터 렌더)을 통과하는 E2E 스위트.
기존 `e2e/*.spec.ts`(mock 인증, `VITE_E2E_MOCK`)와 별개이며, 그쪽은 비로그인 화면·UI 검증 전용으로 유지된다.

## 실행

```bash
npm run test:e2e:emulator
```

`firebase emulators:exec`가 에뮬레이터 수명주기를 관리한다. 요구 사항: Java(JDK), `firebase-tools`(devDependency 아님 — `npx firebase` 글로벌/캐시 사용).
`playwright test --config playwright.emulator.config.ts`를 단독 실행하면 globalSetup이 에뮬레이터 부재를 감지하고 안내 메시지와 함께 실패한다.

## 구조

| 파일 | 역할 |
|---|---|
| `constants.ts` | demo 프로젝트 ID(`demo-e2e-disability`), 포트, 시드 계정/기관/이용자 상수 |
| `seed.ts` | Admin SDK로 에뮬레이터 초기화 후 시드. **Custom Claims(role/orgId) 설정 필수** — rules가 `request.auth.token.*`로 검증 |
| `global-setup.ts` | 에뮬레이터 기동 확인 + 시드 실행 |
| `helpers.ts` | `signInAs(page, 'admin' \| 'employee')` — `window.__E2E__.signIn`으로 팝업 없이 로그인 |
| `auth-roles.spec.ts` | 역할별 로그인/라우팅 가드/로그아웃 |
| `core-data.spec.ts` | 시드 데이터가 rules를 통과해 관리자/지원사 화면에 렌더되는지 |

## 동작 원리

- `playwright.emulator.config.ts`의 webServer env가 `VITE_USE_EMULATORS=true` + **demo 프로젝트 ID로 Firebase 설정을 덮어써** 운영 백엔드 접근을 원천 차단한다 (Vite는 OS 환경변수를 `.env`보다 우선).
- `src/lib/firebase.ts` · `src/lib/firebaseAuth.ts`가 이 플래그를 보고 `connectAuthEmulator`/`connectFirestoreEmulator` 등을 호출하고 `window.__E2E__` 로그인 헬퍼를 노출한다. 프로덕션 빌드에서는 조건이 상수 false라 **전부 번들에서 제거**된다(빌드 후 grep으로 확인됨).
- 로그인은 Google 팝업 대신 에뮬레이터에 시드된 이메일/비밀번호 계정을 쓴다(에뮬레이터는 프로바이더 활성화 여부를 검증하지 않음).

## 주의 (과거에 실제로 깨졌던 지점)

1. **`firebaseAuth.ts`(경량 진입)에도 connectAuthEmulator가 필요하다.** main.tsx가 firebase.ts보다 먼저 firebaseAuth.ts를 평가하는데, 로그인된 상태로 새로고침하면 세션 복원 네트워크 호출이 즉시 나간다. 한쪽에만 연결하면 `auth/emulator-config-failed`.
2. **`window.__E2E__`는 정적 import로 등록한다.** 동적 `import('firebase/auth')`는 Vite dev 서버가 신규 의존성 재최적화로 페이지를 강제 리로드시켜 테스트가 무더기로 깨진다.
3. `signInAs`는 일시적 실패(컨텍스트 파괴, `auth/network-request-failed`)에 한해 재시도한다 — 콜드 스타트 직후 병렬 워커 때문.
4. **"Execution context was destroyed" / `goto` ERR_ABORTED 플레이크의 실제 원인은 `public/sw-purge.js`였다** (2026-10). 테스트마다 새 컨텍스트라 localStorage가 비어 있어, 첫 로드 1초 뒤 무조건 `location.reload()`가 실행되며 `evaluate`·`goto`를 끊었다. 지금은 SW가 페이지를 제어할 때만 리로드한다 — 이 조건을 되돌리면 플레이크가 재발한다. Vite 재최적화 리로드는 dev 서버 로그(`webServer.stdout: 'pipe'`)에 `new dependencies optimized`가 찍히는지로 먼저 확인할 것.
5. 시드의 `yearMonth`는 실행 시점 로컬 기준 — `classMatchings`가 당월이어야 지원사 화면에 이용자가 보인다.

## 시드 계정

| 역할 | 이메일 | 비밀번호 |
|---|---|---|
| admin | `admin@e2e.test` | `e2e-Admin!234` |
| employee | `employee@e2e.test` | `e2e-Employee!234` |

기관 `e2e-org`(승인됨), 이용자 홍길동·김이음(A반), 반편성은 employee에게 배정.

## 확장 가이드

- 새 플로우 스펙은 이 디렉터리에 `*.spec.ts`로 추가하면 자동 포함된다.
- **쓰기 테스트**는 시드 데이터를 변경하므로, 다른 테스트가 그 데이터에 의존하지 않게 자기 전용 문서를 만들거나 시드에 전용 데이터를 추가할 것 (워커가 병렬 실행됨).
- Functions까지 검증하려면 `cd functions && npm run build` 후 npm 스크립트의 `--only`에 `functions`를 추가 (현재 앱은 functions 에뮬레이터(5001)에 연결만 해두고 띄우지는 않음).
