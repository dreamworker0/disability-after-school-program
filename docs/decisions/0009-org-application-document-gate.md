# ADR-0009: 기관 신청 증빙서류 접수 게이트 (명백한 비영리 미증빙은 접수 자체를 거부)

- **상태**: Accepted
- **날짜**: 2026-08-13

## 맥락

`/apply` 기관 사용 신청은 **누구나 로그인 없이** 호출할 수 있는 공개 엔드포인트
(`submitOrgApplication`)다. 종전 흐름은 이랬다:

1. 신청 → 검증 없이 Storage 업로드 + `organizations/{orgId}` (`status: "pending"`) 생성
2. `autoApproveOrgApplication` 트리거가 **생성된 뒤에** 서류를 OCR 해, 엄격 조건을 모두
   만족하면 자동 승인 / 아니면 `pending` 유지 → superAdmin 수동 검토

즉 **어떤 파일을 올려도 접수는 100% 성공**했다. 실제 운영에서 고유번호증이 아닌 엉뚱한 서류
(신분증·시설 신고증·무관한 사진·영리법인 사업자등록증)가 들어와, 신청자는 "접수됐다"는 화면을
보고 기다리고 superAdmin 은 반려 처리를 하는 낭비가 반복됐다. 신청자 입장에서도 **무엇이
잘못됐는지 그 자리에서 알 방법이 없었다** — 반려 알림톡을 받아야 알 수 있었다.

## 결정

**접수 시점에 OCR 판별을 넣고, 비영리 증빙이 명백히 아니면 문서 생성 전에 거부한다.**

### 1. 판정은 세 갈래 — 명백할 때만 막는다 (fail-open)

판정 로직은 [functions/src/utils/orgDocumentScreening.ts](../../functions/src/utils/orgDocumentScreening.ts)
한 곳에 모았다(접수 게이트와 자동 승인이 같은 기준을 쓴다).

| 판정 | 조건 | 결과 |
|------|------|------|
| `reject` | 판독불가 · 증빙서류 아님 · 사회복지시설 신고증 · 기관명/번호 모두 판독 실패 · 명백한 영리법인 | **접수 거부** (Storage 업로드도, 문서 생성도 안 함) |
| `review` | 위에 해당하지 않지만 비영리로 확정도 못 함 | 접수 O, `pending` → superAdmin 수동 검토 (종전과 동일) |
| `pass` | 고유번호증 또는 비영리 점수 ≥ 50 | 접수 O, 자동 승인 후보 |

**"비영리로 확정되지 않으면 전부 차단"은 채택하지 않았다.** AI 판별은 흐린 사진·특이 서식에서
틀리고, 접수를 막으면 정상 기관이 서비스에 들어올 경로가 사라진다(재시도해도 같은 결과다).
오탐 1건의 비용(기관을 영구히 못 받음) > 미탐 1건의 비용(수동 반려 1회)이라고 봤다.
정책을 뒤집고 싶으면 같은 파일의 `BLOCK_UNDETERMINED` 한 줄을 `true` 로 바꾸면 된다.

**OCR 호출 자체가 실패하면 차단하지 않는다.** Gemini 장애로 신청 접수 전체가 멈추는 쪽이
이상한 서류 몇 건이 `pending` 으로 들어오는 것보다 나쁘다.

### 2. 거부 사유는 신청자에게 그대로 전달한다

`failed-precondition` + `details.code`(`UNREADABLE` / `NOT_A_CERTIFICATE` / `NOT_ACCEPTED_TYPE` /
`NO_IDENTIFIERS` / `FOR_PROFIT`)로 돌려주고, 화면은 서버 문구를 그대로 띄운 뒤 파일 선택 영역을
빨갛게 강조한다([orgApplicationError.ts](../../src/lib/orgApplicationError.ts)).
오탐에 대비해 **‘이용 문의하기’ 안내를 반려 문구에 항상 붙인다** — 이게 유일한 우회 경로다.

부수적으로 `submitOrgApplication` 의 catch 가 `HttpsError` 까지 `internal` 로 덮던 문제를 고쳤다
(용량 초과·형식 오류도 "시스템 오류"로만 보이고 있었다).

### 3. Gemini 호출은 신청당 1회를 유지한다

접수 게이트가 분석한 결과를 문서의 `aiVerifyDetail`·`screening` 에 저장하고,
`autoApproveOrgApplication` 이 값이 있으면 **재사용**한다(없으면 종전대로 직접 OCR).
게이트 도입으로 호출이 2배가 되지 않는다.

### 4. Rate Limit 은 2단계

거부된 시도도 Gemini 를 쓰므로, 공개 엔드포인트의 비용 남용을 막되 서류를 두어 번 잘못 올린
신청자가 잠기지 않아야 한다.

- 서류 판별: 이메일당 **시간당 10회** (`submitOrgApplicationScreen`)
- 실제 접수: 이메일당 **시간당 3회** (종전과 동일, 판별 통과 후에만 차감)

## 결과 · 남은 것

- 차단된 신청은 **어디에도 기록이 남지 않는다** — Cloud Logging 의 `WARNING` 로그
  (`code`·`documentCategory`·마스킹된 이메일)가 유일한 흔적이다. 차단 건수 추이를 보고 임계값을
  조정하려면 로그 기반 지표를 따로 만들어야 한다.
- `사회복지시설신고증` 거부는 신청 화면 안내문("증빙서류로 인정되지 않습니다")과 같은 기준을
  코드로 옮긴 것이다. 정책이 바뀌면 두 곳(화면 안내 + 스크리닝)을 함께 고쳐야 한다.
- 판별 정확도는 프롬프트가 돌려주는 `documentCategory`·`entityType` 에 의존한다. 오탐/미탐이
  보이면 임계값(`NONPROFIT_SCORE_THRESHOLD`·`FOR_PROFIT_SCORE_THRESHOLD`)보다
  **프롬프트의 분류 정의**를 먼저 손보는 편이 낫다.
