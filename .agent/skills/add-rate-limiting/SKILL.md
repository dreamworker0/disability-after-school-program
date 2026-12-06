---
name: add-rate-limiting
description: 새 Cloud Function(onCall/onRequest)에 Rate Limiting을 적용하는 절차 가이드. Firestore 기반 + Remote Config 연동 아키텍처.
---

# Rate Limiting 적용 스킬

유틸 본체는 `functions/src/utils/rateLimit.ts`, 기본 한도는 `functions/src/utils/constants.ts`에 있다.

## 아키텍처 개요

```
클라이언트 요청
    │
    ▼
onCall/onRequest 함수 (인증 확인)
    │
    ▼
checkRateLimitByUid(functionName, uid, max, windowSec)
    ├─ Firestore `_rateLimits/{functionName}:{uid}:{windowKey}` 문서를
    │   트랜잭션으로 읽고 카운트 +1 (windowKey = 윈도우 시작 타임스탬프)
    ├─ 한도 초과 → HttpsError("resource-exhausted") throw
    ├─ 통과 → 비즈니스 로직 진행
    └─ Firestore 오류 → 경고 로그만 남기고 통과 (fail-open: 장애 시 기능 차단 방지)
```

- `checkRateLimitByUid`: 초과 시 **throw** — 호출부는 그냥 `await`만 하면 된다.
- `checkRateLimitByIp`: 초과 여부를 **boolean으로 반환** — 호출부가 직접 분기해야 한다.
- 한도 값은 리터럴로 직접 넘기거나, `DEFAULT_RATE_LIMITS`/`getRateLimits()`(Remote Config 연동)에서 가져온다.

---

## 적용 절차

### Step 1: 한도 결정

**한도 설정 기준:**

| 함수 유형 | 권장 한도 | 이유 |
|----------|:--------:|------|
| 결제/주문 | 5회/분 | 결제 남용 방지 |
| AI API 호출 | 5회/5분 | Gemini API 비용 제어 |
| 알림톡/이메일 | 3회/시간 | 스팸 방지 + 발송 비용 |
| 기관 가입/탈퇴 | 3~5회/시간 | 반복 호출 방지 |
| OCR/문서 분석 | 3회/분 | 무거운 연산 보호 |
| 일반 API | 10회/분 | 기본 보호 |

운영 중 Remote Config로 조정할 필요가 있는 한도라면 `functions/src/utils/constants.ts`의 `DEFAULT_RATE_LIMITS`에 키를 추가한다(폴백 겸 기본값). 그렇지 않으면 호출부에 리터럴로 넘겨도 된다 — 실제 코드에 두 방식이 공존한다.

```ts
// functions/src/utils/constants.ts — as const 객체. 키를 추가하면
// RateLimitKey 타입과 RATE_LIMITS(동기 alias), getRateLimits()에서 사용 가능해진다.
export const DEFAULT_RATE_LIMITS = {
    // ... 기존 항목 (holidayProxy, ocrDocument, joinOrganization, sendApprovalEmail) ...
    newFunctionName: { max: 5, windowSec: 60 },  // 분당 5회
} as const;
```

### Step 2: import 및 호출 (실제 코드 패턴)

**uid 기반 (onCall, 초과 시 throw)** — 인증 확인 직후, 비즈니스 로직 직전에 호출:

```ts
import { checkRateLimitByUid } from "../utils/rateLimit";

// 패턴 A: 리터럴 한도 (예: functions/src/api/askAI.ts)
await checkRateLimitByUid("askAI", uid, 5, 60);

// 패턴 B: 상수 참조 (예: functions/src/api/ocrDocument.ts)
import { RATE_LIMITS } from "../utils/constants";
await checkRateLimitByUid("ocrDocument", request.auth.uid,
    RATE_LIMITS.ocrDocument.max, RATE_LIMITS.ocrDocument.windowSec);
```

> 비인증이지만 이메일 등 식별자가 있으면 uid 자리에 그 값을 넣어 재사용한다 (예: `functions/src/api/submitOrgApplication.ts`는 이메일 기반).

**IP 기반 (onRequest, boolean 반환)** — 반환값을 반드시 분기 (예: `functions/src/utils/createAuthenticatedProxy.ts`):

```ts
import { checkRateLimitByIp } from "../utils/rateLimit";
import { getRateLimits } from "../utils/constants";

const rateLimit = await getRateLimits("holidayProxy");   // Remote Config → 폴백 DEFAULT
const exceeded = await checkRateLimitByIp("holidayProxy", ip, rateLimit.max, rateLimit.windowSec);
if (exceeded) {
    res.status(429).json({ error: "요청이 너무 많습니다." });
    return;
}
```

### Step 3: index.ts에 함수 등록 (기존 절차대로)

---

## 현재 적용 현황 — 문서 스냅샷 대신 직접 조회

적용 함수 목록은 코드보다 빨리 늙으므로 여기 표로 두지 않는다. 항상 직접 확인한다:

```bash
grep -rn "checkRateLimit" functions/src/
```

- `DEFAULT_RATE_LIMITS`의 현재 키: `functions/src/utils/constants.ts` 상단 참조 (holidayProxy·ocrDocument·joinOrganization·sendApprovalEmail — 나머지 호출부는 리터럴 한도).

**적용 제외 원칙** (Rate Limiting이 불필요한 함수):

| 대상 | 제외 이유 |
|------|----------|
| Firestore 트리거 전체 | 시스템이 호출, 사용자 직접 호출 불가 |
| 스케줄러 함수 전체 | Cloud Scheduler가 호출 |
| superAdmin/admin 전용 + 서버측 권한 검증이 있는 함수 | 호출자 자체가 강하게 제한됨 (예: disableUser, restoreUser) |

---

## Remote Config 연동

`getRateLimits()`를 쓰는 호출부는 한도를 **재배포 없이** 조정할 수 있다 (리터럴/`RATE_LIMITS` 상수 호출부는 재배포 필요):

1. Firebase Console → Remote Config
2. 파라미터 키 **`rate_limits`**에 JSON 설정: `{"holidayProxy": {"max": 10, "windowSec": 3600}, ...}`
3. `getRateLimits()`(functions/src/utils/constants.ts)가 서버 템플릿을 5분 인메모리 캐시로 조회
4. 조회 실패·미설정 시 `DEFAULT_RATE_LIMITS` 폴백

---

## 주의사항

1. **Firestore 비용**: 체크마다 트랜잭션 1회(read + write). 대량 트래픽 함수는 비용 고려. 만료 문서 정리는 스케줄러가 아니라 GCP 콘솔의 `_rateLimits` 컬렉션 `expiresAt` 필드 TTL 정책으로 처리한다 (정리 스케줄러는 비용 문제로 해제됨 — rateLimit.ts 주석 참고).
2. **fail-open**: Firestore 장애 시 Rate Limit은 무시되고 요청이 통과한다(기능 차단 방지). 절대 차단이 필요한 곳엔 추가 방어를 둔다.
3. **한도 설정 시**: 정상 사용 패턴을 분석한 뒤 여유를 두고 설정 (너무 낮으면 UX 저하).
4. **에러 메시지**: `resource-exhausted` 코드가 반환되면 프론트엔드에서 "잠시 후 다시 시도해주세요" 안내.
5. **테스트**: 단위 테스트는 `functions/src/__tests__/rateLimit.test.ts` 참고. 에뮬레이터에서도 카운트가 실제로 누적되므로 반복 테스트 시 한도에 걸릴 수 있다 — `_rateLimits` 컬렉션 문서를 지우거나 윈도우 경과를 기다린다.
