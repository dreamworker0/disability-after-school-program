---
description: Cloud Functions 코딩 컨벤션. functions/ 디렉터리의 코드를 작성하거나 수정할 때 반드시 따른다.
---

# ☁️ Cloud Functions 코딩 컨벤션

이 문서는 `functions/` 디렉터리의 Cloud Functions 백엔드 코드를 작성할 때 따라야 할 규칙이다.

> 프론트엔드(React) 코드 규칙은 `coding-conventions.md`를 참고한다.

---

## 1. 기술 스택

- **런타임**: Node.js 22 (`engines.node: "22"`)
- **모듈 시스템**: TypeScript ESM (`import` / `export`)
- **Firebase**: `firebase-admin` v13, `firebase-functions` v7 (2nd gen)
- **주요 라이브러리**: `@google/genai`, `@sentry/node`, `nodemailer`, `uuid`

> ⛔ `googleapis`는 재도입 금지 목록(R7)에 있다 — [do-not-reintroduce.md](do-not-reintroduce.md) 참고. 필요하면 개별 `@google-cloud/*` 클라이언트만 추가한다. 정확한 버전은 `functions/package.json`이 기준이다.

---

## 2. 파일 구조 규칙

### 2.1 모듈 분리 원칙

- **1개 파일 = 1개 기능 영역**: 파일 이름이 기능을 대표 (예: `ocrDocument.ts`, `holidayProxy.ts`)
- **index.ts는 등록만**: 비즈니스 로직 없이 `import` + `export` 만 작성
- **헬퍼 모듈**: 여러 함수에서 공유하는 로직은 별도 파일로 분리 (예: `calendarSync.ts`, `helpers.ts`)

### 2.2 index.ts 등록 패턴

```ts
// 섹션 주석으로 그룹핑
// ========================
// 기능 이름 (한글)
// ========================
export { functionName } from "./fileName";
```

### 2.3 Firebase Admin 초기화

```ts
// index.ts에서 최초 1회만 호출
import { initializeApp } from "firebase-admin/app";
initializeApp();

// 개별 모듈에서는 서비스만 가져옴
import { getFirestore } from "firebase-admin/firestore";
const db = getFirestore();
```

---

## 3. 함수 유형별 필수 설정

> 상세 코드 템플릿은 [add-cloud-function 스킬](../skills/add-cloud-function/SKILL.md)을 참고한다.

### 3.1 공통 필수 설정

| 설정 | 값 | 이유 |
|------|-----|------|
| `region` | `asia-northeast3` (서울) | 사용자가 한국에 집중, 지연 최소화 |
| `cors` | `true` (HTTP 함수) | 프론트엔드에서 직접 호출 시 CORS 필요 |
| `timeZone` | `Asia/Seoul` (스케줄 함수) | 한국 시간 기준으로 실행 — **cron 식도 KST 그대로** 적는다 (`"0 4 * * *"` = 매일 04:00 KST). UTC 로 환산해 적으면 15시간 어긋난다 |
| `retryCount` | `0` (스케줄 함수) | 중복 실행 방지 |

### 3.2 무거운 작업

기본값(`256MiB`, `60s`)으로 부족한 경우에만 명시한다:
- OCR/AI 함수: `memory: "512MiB"`, `timeoutSeconds: 120`
- 백업/아카이빙: `memory: "1GiB"`, `timeoutSeconds: 540`

### 3.3 Firestore 트리거 무한 루프 방지

트리거가 같은 문서를 수정하는 경우 반드시 제어 장치를 둔다:
- `syncSource` 플래그: 외부 동기화(캘린더 등)로 인한 업데이트를 구별
- 변경 필드 비교: `before.data()` vs `after.data()`에서 실제 변경이 있을 때만 동작

### 3.4 데이터 무결성 및 동시성 제어 활용

- **트랜잭션(Transaction) 필수 적용**: `createActivityRecordSafe` 등 데이터 정합성이 중요하거나, 동시에 여러 접근이 일어나 중복/충돌 오류(Race Condition)가 발생할 가능성이 있는 데이터 기능(예: 중복 활동 기록 작성 방지, 활동 시간 합산 계산 등)은 반드시 `db.runTransaction` 내부에서 락(Lock)을 획득하고 업데이트 해야 한다.
- **예외 처리와 Lock**: Transaction 실패나 무한 재시도 시의 회피를 대비하여, 트랜잭션 구문 내부에서 최신 문서를 읽고 조건(잔여 수량, 기 예약 여부 등)을 검증하는 로직을 반드시 포함한다.

---

## 4. 에러 처리

```ts
try {
    // 비즈니스 로직
    console.log("성공 메시지:", docId);
} catch (err: unknown) {
    console.error("실패 설명:", (err as Error).message);
    // HTTP 함수: res.status(500).json({ error: (err as Error).message });
    // 트리거/스케줄: 에러를 로그만 남기고 throw 하지 않음 (재시도 방지)
}
```

### 에러 처리 규칙

1. **HTTP 함수**: try-catch로 감싸고 `res.status(500).json()`으로 응답
2. **트리거/스케줄 함수**: 개별 항목 처리 실패 시 로그만 남기고 계속 진행 (전체 실패 방지)
3. **로그 언어**: 영문 + 한글 혼용 허용 (Firebase 로그에서 검색 용이)

---

## 5. 환경변수

```bash
# functions/.env (배포 시 자동 적용) — 비밀이 아닌 설정값만
HOLIDAY_API_KEY=...
ALIMTALK_PROXY_URL=...
GMAIL_USER=...
NEW_ORG_ALERT_EMAIL=...
```

```ts
// 사용
const apiKey = process.env.HOLIDAY_API_KEY;
```

> ⚠️ Secret Manager(defineSecret)로 이전된 키(`GEMINI_API_KEY`, `TOSS_SECRET_KEY`, `GMAIL_APP_PASSWORD`, `ALIMTALK_PROXY_TOKEN` — 공용 정의는 `functions/src/utils/secretParams.ts`)는 `.env`에 두면
> 배포 시 "Secret environment variable overlaps non secret environment variable" 에러가 난다.
> 시크릿은 `firebase functions:secrets:set <키>`로 등록하고, 사용하는 함수의 옵션 `secrets: [...]`에 선언해야 마운트된다.
> 에뮬레이터용 값은 `functions/.secret.local`에 둔다. 상세: [secure-coding-guidelines.md](secure-coding-guidelines.md) §2.

> ⚠️ `.env` 파일은 `.gitignore`에 등록되어 있다. 새 환경변수 추가 시 팀원에게 공유 필요.

---

## 6. 푸시 알림 (sendNotification)

헬퍼 위치는 `functions/src/utils/sendNotification.ts` — `api/`·`triggers/`·`scheduler/`에서는 `../utils/sendNotification`으로 import한다 (`utils/` 내부에서는 `./sendNotification`).

```ts
import { sendPushToOrg } from "../utils/sendNotification";

// 특정 사용자 제외하고 기관 전체에 푸시
await sendPushToOrg(
    orgId,
    { title: '알림 제목', body: '알림 내용' },
    excludeUid  // 선택: 이 UID는 알림에서 제외
);
```

---

## 7. 알림톡 발송 (sendAlimtalk)

카카오 알림톡은 Cafe24 PHP 프록시를 경유하여 알리고 API로 전송한다.

```ts
import { sendApprovalAlimtalk } from "../utils/sendAlimtalk";

// 기관 승인 시 알림톡 (phone, name, centerName, inviteCode)
await sendApprovalAlimtalk(phone, name, centerName, inviteCode);
```

> 새 알림톡 템플릿을 추가하는 절차는 [add-alimtalk-template 스킬](../skills/add-alimtalk-template/SKILL.md) 참고.

### 환경변수

```bash
# functions/.env (비밀 아님)
ALIMTALK_PROXY_URL=https://example.cafe24.com/send_alimtalk_disability_activity_record_proxy.php
```

`ALIMTALK_PROXY_TOKEN`은 Secret Manager 시크릿이다 (§5 참고) — 알림톡을 (간접) 발송하는 함수는 옵션에 `secrets: [ALIMTALK_PROXY_TOKEN]`(`functions/src/utils/secretParams.ts`에서 import)을 선언해야 한다.

### 주의사항

1. PHP 프록시 호출 시 `X-API-Token` 헤더 필수
2. 전화번호는 하이픈 제거 후 전송 (헬퍼 내부에서 자동 처리)
3. 알리고 템플릿과 메시지 본문이 정확히 일치해야 함 (줄바꿈 LF 기준)
4. `tpl_code` 파라미터로 템플릿 지정
5. **발송 요청은 자동 재시도 금지** — 발송 POST는 비멱등이라 프록시가 이미 전달한 뒤 응답만 늦어도 재시도하면 사용자에게 중복 발송된다. `fetchWithRetry`는 `retries: 0`으로, 스케줄러는 `retryCount: 0`으로 (실패는 로그로 남기고 수동 재발송)

---

## 8. 배포

```bash
# Functions만 배포
firebase deploy --only functions

# 특정 함수만 배포
firebase deploy --only functions:functionName
```

> ⚠️ 배포 전 반드시 Node 22 확인: `fnm use 22 && node --version`
