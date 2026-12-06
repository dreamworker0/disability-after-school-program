---
name: add-alimtalk-template
description: 카카오 알림톡 신규 템플릿 발송 함수를 추가하거나 기존 본문을 수정할 때 사용하는 절차 가이드 (Cafe24 PHP 프록시 → 알리고)
---

# 알림톡 템플릿 추가 스킬

카카오 알림톡은 **Cloud Functions → Cafe24 PHP 프록시 → 알리고(Aligo) API** 경로로 발송된다. 발송 헬퍼는 `functions/src/utils/sendAlimtalk.ts`(및 `sendManualApprovalAlimtalk.ts`)에 있다.

> ⛔ **가장 흔한 실패 원인**: 코드의 `message_1` 본문이 알리고에 **등록된 템플릿과 글자 단위로 일치하지 않음**. 변수 치환부(`#{...}`)를 제외한 고정 문구·띄어쓰기·줄바꿈이 1자라도 다르면 알리고가 발송을 거부한다.

---

## 1. 사전 조건 (코드 작업 전)

1. **알리고 콘솔에 템플릿이 먼저 등록·승인**되어 있어야 한다. 템플릿이 없으면 코드만으로는 절대 발송되지 않는다.
2. 승인된 **`tpl_code`** (예: `UH_3879`)를 확보한다.
3. 등록된 **본문 원문**을 그대로 복사해 둔다 (이 문자열이 코드의 기준).

---

## 2. 발송 함수 작성 — `sendAlimtalk.ts`에 추가

기존 `sendApprovalAlimtalk`(`tpl_code: "UH_3879"`)를 템플릿으로 삼아 동일 구조로 작성한다.

```ts
export async function sendXxxAlimtalk(
    phone: string, name: string, centerName: string, inviteCode: string
): Promise<AlimtalkResult> {
    const proxyUrl = process.env.ALIMTALK_PROXY_URL;
    const proxyToken = process.env.ALIMTALK_PROXY_TOKEN;
    if (!proxyUrl || !proxyToken) {
        console.error("[Alimtalk] ❌ 프록시 환경변수가 설정되지 않았습니다.");
        return { success: false, message: "프록시 환경변수 미설정" };
    }

    const cleanPhone = phone.replace(/-/g, "");        // ① 하이픈 제거 필수

    // ② 본문은 배열 + join("\n") — Node의 \n 은 확실히 LF(0x0A)
    //    알리고 등록 템플릿과 글자 단위로 동일해야 한다.
    const message = [
        `안녕하세요. ${name}님!`,
        // ... 등록 템플릿과 동일한 고정 문구 ...
    ].join("\n");

    const aligoParams: Record<string, string> = {
        tpl_code: "UH_XXXX",                            // ③ 승인된 tpl_code
        receiver_1: cleanPhone,
        recvname_1: name,
        subject_1: "장애청소년방과후활동기록관리",
        emtitle_1: "강조 표기 제목",
        message_1: message,
        // 버튼 없는 템플릿은 button_1 미포함 (있는 템플릿만 추가)
    };

    try {
        const response = await fetchWithRetry(proxyUrl, {
            method: "POST",
            headers: { "Content-Type": "application/json", "X-API-Token": proxyToken }, // ④ 헤더 필수
            body: JSON.stringify({ aligo_params: aligoParams }),
            timeoutMs: 8000, retries: 3, baseDelayMs: 1000,  // ⑤ 재시도 1→2→4초
        });
        const rawResult = await response.json() as Record<string, unknown>;
        const result: AlimtalkResult = {
            success: Boolean(rawResult.success),
            code: typeof rawResult.code === 'number' ? rawResult.code : undefined,
            message: typeof rawResult.message === 'string' ? rawResult.message : undefined,
        };
        if (!result.success) {
            console.error(`[Alimtalk] ❌ 발송 실패: code=${result.code}, message=${result.message}`);
        }
        return result;                                  // ⑥ 예외 던지지 말고 결과 객체 반환
    } catch (err: unknown) {
        console.error("[Alimtalk] ❌ 프록시 호출 예외:", (err as Error).message);
        return { success: false, message: (err as Error).message };
    }
}
```

---

## 3. 필수 준수 사항

| # | 항목 | 이유 |
|---|------|------|
| ① | 전화번호 `replace(/-/g, "")` 로 하이픈 제거 | 알리고는 숫자만 허용 |
| ② | 본문은 `[...].join("\n")` | CRLF 혼입 방지 — LF만 사용해야 템플릿 일치 |
| ③ | `tpl_code` = 알리고 승인 코드 | 미승인/오타 시 거부 |
| ④ | `X-API-Token` 헤더 + `ALIMTALK_PROXY_TOKEN` | 프록시 인증 |
| ⑤ | `fetchWithRetry` 사용 | 일시적 네트워크 오류 대비 |
| ⑥ | throw 대신 `AlimtalkResult` 반환 | 알림 실패가 본 트랜잭션(승인 등)을 깨지 않도록 |

> **환경변수/시크릿 (2026-06 Secret Manager 전환 이후)**
> - `ALIMTALK_PROXY_URL`: 비밀 아님 → `functions/.env` 유지.
> - `ALIMTALK_PROXY_TOKEN`: **Secret Manager `defineSecret`** — `functions/src/utils/secretParams.ts`에 단일 정의. 헬퍼는 `process.env`로 읽지만, 시크릿은 함수 옵션에 선언한 함수에만 마운트되므로 **헬퍼를 (간접) 호출하는 모든 배포 함수가 `secrets: [ALIMTALK_PROXY_TOKEN]`을 선언해야 한다** (예: `functions/src/utils/sendManualApprovalAlimtalk.ts`, `functions/src/triggers/autoApproveOrgApplication.ts`). 누락 시 런타임에 "프록시 환경변수 미설정"으로 조용히 실패한다.
> - 최초 1회 `firebase functions:secrets:set ALIMTALK_PROXY_TOKEN` 등록 후 배포(미등록 시 functions 배포 실패). `functions/.env`에 같은 키가 남아 있으면 바인딩 충돌로 배포가 400 실패. 로컬/에뮬레이터 값은 `functions/.secret.local`.
> - 값을 코드에 하드코딩하지 않는다 (D12). 상세: [cloud-functions 룰 §5](../../rules/cloud-functions.md).

---

## 4. 호출부 연결

- 트리거/스케줄러/콜러블에서 `await sendXxxAlimtalk(...)` 호출 후 `result.success`를 로깅·분기한다.
- 알림 발송은 **부가 작업**이므로 실패해도 주 로직을 롤백하지 않는다 (위 ⑥).
- 예시 호출부: `functions/src/triggers/notifyRoleChange.ts`, `functions/src/utils/sendApprovalSideEffects.ts`.

---

## 5. 체크리스트

- [ ] 알리고 콘솔에 템플릿 등록·승인 완료, `tpl_code` 확보
- [ ] `message_1` 본문이 등록 템플릿과 **글자 단위 일치** (고정 문구·띄어쓰기·LF 줄바꿈)
- [ ] 전화번호 하이픈 제거
- [ ] `X-API-Token` 헤더 포함, `fetchWithRetry`로 재시도
- [ ] 예외 대신 `AlimtalkResult` 반환 (주 트랜잭션 보호)
- [ ] 헬퍼를 (간접) 호출하는 모든 배포 함수 옵션에 `secrets: [ALIMTALK_PROXY_TOKEN]` 선언 (`functions/src/utils/secretParams.ts`에서 import)
- [ ] `index.ts`는 export만, 로직은 모듈에 (D13)
- [ ] 자동 교정 루프 실행 (functions tsc/lint/build)
