# ADR-0010: 슈퍼관리자 대시보드 통계의 전 기간 스캔 — 완화만 하고 남긴 부채

- 상태: **부채** (의식적으로 안고 감)
- 날짜: 2026-08-17
- 관련: `functions/src/caching/computeDashboardStats.ts`, `functions/src/caching/dashboard/builder.ts`,
  `functions/src/scheduler/computeDashboardStatsScheduler.ts`, `src/components/superAdmin/ServiceDashboard.tsx`
- 선행: [ADR-0005](0005-monthly-delta-cache-phased.md) (월 데이터 델타 캐시 — 같은 종류의 문제를 앱 쪽에서 푼 사례)

## 무슨 일이 있었나

`computeAllDashboardStats` 는 6시간마다 다음을 **필터 없이 전량** 읽는다.

```ts
db.collection("organizations").get()
db.collection("users").get()
db.collection("activityRecords").get()   // ← 전 기간, 전 기관
db.collection("beneficiaries").get()
```

`activityRecords` 를 전 기간 읽는 데에는 이유가 있다. 대시보드는 (a) 전체 누적 활동시간,
(b) 기관별 누적 활동시간·마지막 기록일, (c) 전월 대비 지표를 보여주는데, 셋 다 최근 N일만
봐서는 만들 수 없다. 스케줄러 주석은 오랫동안 "최근 30일 activityRecords 를 조회한다"라고
적혀 있었지만 **코드는 전 기간을 읽고 있었다** (이번에 주석을 사실에 맞게 고쳤다).

문제는 비용보다 **실패 방식**이다. 기록이 늘면 512MiB·300s 한도에 먼저 부딪히는데, 그러면
`system/dashboardStats*` 문서가 갱신되지 않은 채 남는다. 화면은 멀쩡히 숫자를 보여주므로
**아무도 통계가 멈춘 걸 모른다.**

## 결정

근본 해결(월별 사전집계)은 이번에 하지 않는다. 대신 세 가지로 완화하고 부채로 남긴다.

1. **`select()` 로 필요한 필드만 받는다.**
   builder 가 기록에서 실제로 읽는 건 `orgId|organizationId`, `createdBy`,
   `timestamp|createdAt|date`, `startTime`, `endTime` 뿐이다. 활동기록 문서에는 지원내용·
   활동내용·관찰기록 같은 긴 텍스트가 함께 들어 있어, 통째로 받으면 페이로드와 역직렬화
   비용이 수 배가 된다. read **건수**는 그대로지만(Firestore 는 문서 단위 과금) 실제 한계인
   메모리·시간이 크게 줄어든다.
2. **실패를 알린다.** 스케줄러가 예외를 Discord 로 알린 뒤 다시 던진다(재시도·실패 표시 유지).
3. **낡음을 화면에 드러낸다.** `ServiceDashboard` 가 `lastUpdatedAt` 을 상대 표기로 보여주고,
   배치 주기의 두 배(12시간)를 넘기면 경고색으로 바꾼다. 값 자체는 예전부터 캐시 문서에
   들어 있었지만 화면 어디에도 노출되지 않았다.

## 왜 지금 근본 해결을 하지 않았나

사전집계로 바꾸려면 `기관 × 월` 단위 집계 문서를 만들고, 활동기록 생성·수정·삭제 트리거가
그 집계를 증분 갱신해야 한다. 그러면 (a) 트리거 실패 시 집계가 조용히 틀어지는 새로운
정합성 문제가 생기고, (b) 기존 값과 대조할 백필·검증 절차가 필요하며, (c) 대시보드 숫자가
틀리면 운영 판단이 틀어진다. 지금 규모에서 배치는 아직 여유가 있으므로, **"틀린 숫자"보다
"느린 배치"가 낫다**고 봤다.

## 남은 작업 — 언제 손대야 하나

아래 중 하나라도 관찰되면 사전집계로 전환한다.

- `[computeDashboardStats] 완료: {ms}` 로그의 소요 시간이 150초(타임아웃의 절반)를 넘길 때
- 메모리 초과로 함수가 죽기 시작할 때 (Discord 알림으로 먼저 알게 된다)
- 대시보드 화면에 "배치 갱신이 밀리고 있습니다" 경고가 반복해 뜰 때

전환 시 순서: ① 월별 집계 문서 스키마 확정 → ② 백필 스크립트로 과거분 생성 →
③ 배치가 집계 문서와 전량 스캔 결과를 **양쪽 다 계산해 대조**하는 기간을 둔다 →
④ 수치가 일치하면 전량 스캔 제거. (ADR-0005 의 단계적 도입과 같은 방식)
