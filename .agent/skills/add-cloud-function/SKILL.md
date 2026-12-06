---
name: add-cloud-function
description: functions/src/ 디렉터리에 새 Cloud Function을 추가하고 index.ts에 등록하는 패턴 가이드
---

# Cloud Function 추가 스킬

## functions/src/ 디렉터리 구조

역할별 디렉터리로 나뉜다. 새 함수는 반드시 역할에 맞는 디렉터리에 만든다 (`index.ts`에 로직 금지 — D13).

```
functions/src/
├── index.ts       ← 엔트리: initializeApp() + setGlobalOptions() + re-export만
├── api/           ← onCall/onRequest (예: ocrDocument.ts, askAI.ts, joinOrganization.ts, holidayProxy.ts)
├── triggers/      ← Firestore/Auth 트리거 (예: setCustomClaims.ts, notifyRoleChange.ts, onUserDelete.ts)
├── scheduler/     ← 스케줄 함수 (예: backupFirestore.ts, syncHolidays.ts, autoPurgeOrgs.ts)
├── caching/       ← 대시보드 통계 캐시 (computeDashboardStats.ts, refreshDashboardStats.ts)
├── utils/         ← 공유 헬퍼 + 일부 배포 함수 (helpers.ts, rateLimit.ts, constants.ts, secretParams.ts,
│                     sendAlimtalk.ts, sendNotification.ts, sendAdminNotice.ts, sendApprovalEmail.ts 등)
└── __tests__/     ← Jest 테스트 (*.test.ts, 에뮬레이터 통합 테스트는 *.emulator.test.ts)
```

> 위 파일명은 발췌다. 작업 전 `ls functions/src/<디렉터리>`로 실제 목록을 확인한다.
> 일회성 운영 스크립트는 `functions/scripts/`(src 밖)에 둔다.

## 함수 유형별 템플릿

> 전역 기본값은 `functions/src/index.ts`의 `setGlobalOptions`(region asia-northeast3, 256MiB, 120s, maxInstances 50, concurrency 15)로 걸려 있다. 무거운 함수(OCR/AI 512MiB·120s, 백업 1GiB·540s)만 개별 override한다.

### 1. onCall 함수 (`api/`)

```ts
// api/myFunction.ts
import { onCall, HttpsError } from "firebase-functions/v2/https";
import { getFirestore } from "firebase-admin/firestore";

const db = getFirestore();

export const myFunction = onCall(
    {
        region: "asia-northeast3",
        // 필요 시: memory: "512MiB", timeoutSeconds: 60, secrets: [...]
    },
    async (request) => {
        // 인증 확인
        if (!request.auth) {
            throw new HttpsError("unauthenticated", "로그인이 필요합니다.");
        }

        const { param1, param2 } = request.data;

        try {
            // 비즈니스 로직
            return { success: true };
        } catch (err: unknown) {
            console.error("myFunction 실패:", (err as Error).message);
            throw new HttpsError("internal", "처리에 실패했습니다.");
        }
    }
);
```

> 사용자가 직접 호출하는 onCall/onRequest에는 Rate Limiting 적용을 검토한다 — [add-rate-limiting 스킬](../add-rate-limiting/SKILL.md).

### 2. HTTP 함수 (onRequest, `api/`)

```ts
// api/myFunction.ts
import { onRequest } from "firebase-functions/v2/https";
import { wrapHttps } from "../utils/helpers";

export const myFunction = onRequest(
    {
        region: "asia-northeast3",
        cors: true,
    },
    wrapHttps("myFunction", async (req, res) => {
        // 비즈니스 로직
        res.json({ success: true });
    })
);
```

### 3. 스케줄 함수 (onSchedule, `scheduler/`)

```ts
// scheduler/myScheduledFn.ts
import { onSchedule } from "firebase-functions/v2/scheduler";
import * as logger from "firebase-functions/logger";

export const myScheduledFn = onSchedule(
    {
        schedule: "every 1 hours", // 또는 "0 14 * * 1" (월요일 오후 2시)
        timeZone: "Asia/Seoul",
        retryCount: 0,
        timeoutSeconds: 300,
        memory: "512MiB",
    },
    async (event) => {
        try {
            logger.info("스케줄러 작업 시작");
            // 비즈니스 로직
        } catch (error) {
            logger.error("스케줄러 작업 실패", { error });
        }
    }
);
```

> ⚠️ **스케줄러 작성 시 주의사항**
> - **멱등성(Idempotency)**: 타임아웃이나 재시도 시 동일한 작업이 중복 실행되어도 문제가 없도록(예: 발송 완료 상태 기록 확인 등) 설계하세요.
> - **공휴일/휴일 예외**: 업무와 연관된 알림은, 필요시 공휴일을 체크하는 로직을 추가하여 발송을 스킵하거나 익일로 미룹니다.

### 4. Firestore 트리거 (`triggers/`)

```ts
// triggers/onItemCreated.ts
import { onDocumentCreated } from "firebase-functions/v2/firestore";

export const onItemCreated = onDocumentCreated(
    "activityPlans/{docId}",
    async (event) => {
        const data = event.data?.data();
        const docId = event.params.docId;

        if (!data) return;

        try {
            // 비즈니스 로직
            console.log("처리 완료:", docId);
        } catch (err: unknown) {
            console.error("처리 실패:", docId, (err as Error).message);
        }
    }
);
```

> 트리거가 자기 문서를 다시 쓰는 경우 `syncSource` 플래그 또는 before/after 필드 비교로 무한 루프를 막는다 ([cloud-functions 룰 §3.3](../../rules/cloud-functions.md)).

## index.ts 등록 절차

새 파일을 만들었으면 `functions/src/index.ts`의 해당 섹션 주석 아래에 re-export한다:

```ts
// =======================
// 1. API (Callable / HTTP)
// =======================
export { myFunction } from "./api/myFunction";

// =======================
// 3. Scheduler
// =======================
export { myScheduledFn } from "./scheduler/myScheduledFn";
```

> ⚠️ `index.ts`에서 export하지 않으면 배포되지 않는다. 로직은 절대 index.ts에 쓰지 않는다.

## utils/helpers.ts 활용

공통 유틸리티를 적극 활용한다. import 경로는 위치에 따라 `../utils/helpers`(api/·triggers/·scheduler/·caching/에서) 또는 `./helpers`(utils/ 내부에서):

```ts
import { log, wrapHttps, wrapHandler } from "../utils/helpers";

// 구조화 로깅 (Cloud Logging severity 기반 필터링)
log("INFO", "myFunction", "처리 시작", { userId: "abc" });
log("ERROR", "myFunction", "실패", { stack: error.stack });

// HTTP 핸들러 에러 자동 래핑
wrapHttps("myFunction", async (req, res) => { ... });

// onCall/트리거 핸들러 에러 자동 래핑
wrapHandler("myFunction", async (...args) => { ... });
```

## 환경변수와 시크릿

### 비밀이 아닌 설정 → `functions/.env`

`GMAIL_USER`, `ALIMTALK_PROXY_URL`, `NEW_ORG_ALERT_EMAIL` 같은 비밀 아닌 설정만 둔다:

```bash
# functions/.env
MY_CONFIG_VALUE=abcdef
```

```ts
const value = process.env.MY_CONFIG_VALUE;
```

### 비밀(API 키·토큰) → Secret Manager `defineSecret`

API 키/토큰류는 `.env`가 아니라 **Secret Manager**로 관리한다 ([cloud-functions 룰 §5](../../rules/cloud-functions.md)):

1. **정의**: 여러 함수가 공유하는 시크릿은 `functions/src/utils/secretParams.ts`에 단일 정의(현재 `GMAIL_APP_PASSWORD`, `ALIMTALK_PROXY_TOKEN`). 단일 모듈 전용은 그 모듈에서 정의(`GEMINI_API_KEY` → askAI·ocrDocument 등, `TOSS_SECRET_KEY` → confirmPayment).

    ```ts
    import { defineSecret } from "firebase-functions/params";
    const MY_SECRET = defineSecret("MY_SECRET");
    ```

2. **함수 옵션에 선언**: `secrets: [MY_SECRET]`을 선언한 함수에만 동명의 환경변수로 마운트된다. **시크릿을 `process.env`로 읽는 헬퍼를 (간접) 호출하는 모든 배포 함수가 선언해야 한다** — 누락하면 런타임에 "환경변수 미설정"으로 조용히 실패한다.

    ```ts
    export const myFunction = onCall(
        { region: "asia-northeast3", secrets: [MY_SECRET] },
        async (request) => { const key = process.env.MY_SECRET; /* ... */ }
    );
    ```

3. **배포 전 등록** (미등록 시 `deploy --only functions` 실패):

    ```bash
    firebase functions:secrets:set MY_SECRET
    ```

4. **함정**: 같은 키가 `functions/.env`에 남아 있으면 Secret Manager 바인딩과 충돌해 배포가 400으로 실패한다(2026-06-10 TOSS/GEMINI 전환 때 확인). CI(`.github/workflows/deploy.yml`)는 시크릿 키를 functions용 `.env`에서 항상 걸러내므로, **새 시크릿 추가 시 deploy.yml의 필터 목록에도 추가**한다.
5. **로컬/에뮬레이터**: 값은 `functions/.secret.local`에 둔다 (gitignore됨).

## 주의사항

1. **TypeScript ESM**: `import/export` 사용 (CommonJS 아님)
2. **리전**: `asia-northeast3` (서울) 고정
3. **Node 버전**: 22 (package.json `engines.node`로 지정)
4. **Firebase Admin**: `index.ts`에서 한 번만 `initializeApp()`. 개별 모듈에서는 `getFirestore()`, `getAuth()` 등만 호출
5. **에러 타입**: `catch (err: unknown)` → `(err as Error).message` 패턴
6. **CORS**: HTTP 함수는 `cors: true` 옵션 사용
7. **동시성/정합성**: 중복 생성·카운터 등 레이스 가능 쓰기는 `db.runTransaction` 안에서 재조회 후 검증 ([cloud-functions 룰 §3.4](../../rules/cloud-functions.md))

## 배포 및 검증

**표준 경로는 master 푸시 → GitHub Actions 자동 배포**다 (`/deploy` 워크플로우 — [deploy.md](../../workflows/deploy.md)). 푸시 후 `gh run list` / `gh run watch`로 직접 감시한다.

수동 부분 배포가 필요한 예외 상황:

```bash
# Functions만 배포 (특정 함수: --only functions:함수명)
cd functions && npm run build
firebase deploy --only functions

# 로그 확인 (/logs 워크플로우 사용)
firebase functions:log --limit 50
```
