---
name: run-app
description: >
  이 앱(장애청소년 방과후활동 지원 관리 PWA)을 실제로 띄워 변경을 사용자 관점에서 구동·검증하는 방법.
  로그인·rules·실데이터가 필요한 admin/employee 화면(직원 관리, 반 매칭, 활동기록 등)을
  Firebase 에뮬레이터 + Playwright로 끝까지 돌릴 때 사용. 비로그인/랜딩 화면만 볼 때는 mock E2E로 충분.
  "앱 실행/구동/스크린샷", "이 변경이 실제 앱에서 동작하는지 확인" 요청에 해당.
---

# 이 앱을 실행·구동해서 검증하기

Vite + React 19 + Firebase PWA. 대부분의 의미 있는 화면은 **로그인 + Custom Claims + firestore.rules + 실데이터**
뒤에 있어, 단순히 `npm run dev`만 띄우면 로그인 벽에서 막힌다(운영 백엔드 자격증명 없음).
실제로 "구동"하려면 아래 두 경로 중 하나를 쓴다.

## 경로 선택

| 무엇을 볼 건가 | 방법 |
|---|---|
| 로그인 필요 화면(admin/employee 기능 — 직원·반·기록·정산 등) | **에뮬레이터 E2E** (아래) — 시드된 계정으로 실제 인증 파이프라인 통과 |
| 비로그인 화면(랜딩·약관·로그인 폼 자체) | `npm run test:e2e` (mock 인증, `VITE_E2E_MOCK`) |
| 단순 빌드/타입/유닛 확인 | `npm run type-check`, `npm test` (구동 아님) |

## 에뮬레이터 E2E — 사전 요구사항 (콜드 스타트 시 한 번)

1. **Node 22**: `fnm use 22`
2. **Java(JDK)**: Firestore 에뮬레이터에 필요. `java -version`으로 확인(검증 환경엔 OpenJDK 21 존재).
3. **firebase-tools**: `npx firebase --version` (devDependency 아님 — npx 캐시/글로벌 사용. 검증 시 15.19.0).
4. **Playwright 브라우저**: 신규/CI 환경엔 미설치일 수 있다. 실패하면(`Executable doesn't exist ... chrome-headless-shell`):
   ```bash
   npx playwright install chromium
   ```

## 전체 스위트 실행

```bash
npm run test:e2e:emulator
```
내부적으로 `firebase emulators:exec --only auth,firestore --project demo-e2e-disability "npx playwright test --config playwright.emulator.config.ts"`.
`emulators:exec`가 에뮬레이터 수명주기를 관리하고, globalSetup이 시드를 넣는다.
(functions 에뮬레이터는 **띄우지 않는다** — 5001 연결만 해둠. 아래 주의 참고.)

## 특정 스펙/플로우만 구동 (빠른 반복)

스크립트를 거치지 않고 직접 호출하면서 grep을 붙인다:

```bash
npx firebase emulators:exec --only auth,firestore --project demo-e2e-disability \
  "npx playwright test --config playwright.emulator.config.ts <스펙파일일부> --reporter=line"
```
예: `... staff-handover ...` → `e2e/emulator/staff-handover.spec.ts`만 실행.

## 시드 데이터 (매 실행 결정적; `e2e/emulator/seed.ts` · `constants.ts`)

| 항목 | 값 |
|---|---|
| 프로젝트 | `demo-e2e-disability` (demo- 접두사 → 운영 백엔드 차단) |
| admin | `admin@e2e.test` / `e2e-Admin!234` (이름 김관리, uid `e2e-admin`) |
| employee | `employee@e2e.test` / `e2e-Employee!234` (이름 박지원, uid `e2e-employee`) |
| 기관 | `e2e-org` (승인됨), 반 `A반` |
| 이용자 | 홍길동·김이음 (A반, employee에게 배정) |
| 반편성 | employee가 **당월(yearMonth)** A반 담당 (`classMatchings.staffId/staffIds`) |
| dev 서버 포트 | **5180** (mock E2E의 5173과 분리) |

> 쓰기 테스트는 시드를 변경한다. 다른 스펙이 의존하지 않게 자기 전용 데이터를 쓰거나 시드에 추가할 것(워커 병렬).

## 스펙에서 앱을 사용자처럼 구동하기

```ts
import { signInAs } from './helpers';        // window.__E2E__ 로 팝업 없이 로그인
await signInAs(page, 'admin');                // 또는 'employee' — 역할별 대시보드로 라우팅까지 대기
await page.goto('/admin/employees');
await expect(page.getByRole('heading', { name: '직원 관리' })).toBeVisible();
```

선택자 팁(실제 동작 확인됨):
- 직원 목록 행: `getByRole('button', { name: '<이름> 선택' })` (aria-label)
- 상세 패널 수정 진입: `getByTitle('정보 수정')`
- 재직 상태 select: `page.locator('select').filter({ has: page.locator('option[value="resigned"]') })`

## 함정 (실제로 깨졌던 지점)

1. **`goto`가 로그인 직후 `net::ERR_ABORTED`** — `signInAs` 직후 인앱 리다이렉트와 네비게이션이 겹치면 발생. 일시적이므로 재시도로 감싼다:
   ```ts
   for (let i = 1; ; i++) {
     try { await page.goto('/admin/employees'); break; }
     catch (e) { if (i < 3 && String(e).includes('ERR_ABORTED')) { await page.waitForTimeout(1000); continue; } throw e; }
   }
   ```
2. **`page.waitForLoadState('networkidle')` 금지** — Firestore `onSnapshot`의 Listen(WebChannel) 스트림이 항상 열려 있어 networkidle이 영원히 안 온다(테스트 타임아웃). 대신 특정 요소 `toBeVisible`로 대기.
3. **functions 에뮬레이터 미기동** — `disableUser`/`restoreUser` 등 `httpsCallable`은 `FirebaseError: internal`로 실패한다. 호출부가 try/catch로 잡고 흐름을 계속하면 정상(예: 퇴사 처리의 status 업데이트는 그대로 진행). 콘솔의 `Auth 비활성화 실패` 로그는 **예상된 것**. functions까지 검증하려면 `cd functions && npm run build` 후 `--only`에 `functions` 추가.
4. **에뮬레이터 콜드 스타트 직후** 병렬 워커가 몰리면 `auth/network-request-failed` — `helpers.ts`의 `signInAs`가 이미 일시적 실패만 재시도한다.

## 새 플로우 추가

`e2e/emulator/*.spec.ts`로 두면 스위트에 자동 포함. 참고용 예시 스펙: `e2e/emulator/staff-handover.spec.ts`
(퇴사 처리 → 담당 반 재배정 모달 전체 플로우를 admin 로그인부터 끝까지 구동).
