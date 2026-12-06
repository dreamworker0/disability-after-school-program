# ADR-0005: 월 데이터 델타 캐시 단계적 도입 (Phase 0-1 적용, 이후 확장 보류)

- **상태**: 진행 중 (Phase 0-1 적용 완료, 추가 확장은 관찰 후 재확인)
- **날짜**: Phase 0-1 2026-06-12 (`76b89b3`), activityRecords 연결 2026-07-01 (`c6d33ef`)

## 맥락

2026-06 Firestore 읽기 폭증 사고의 주범은 시간당 실행되던 대시보드 통계 풀스캔이었고, 이는
6시간 간격으로 완화한 뒤 재상향을 금지했다([do-not-reintroduce R8](../../.agent/rules/do-not-reintroduce.md)).
그 다음으로 큰 비용원은 **관리자 화면 진입마다 (기관×월) 전체를 다시 읽는 풀스캔**(진입당 5,000+
과금 read)이었다.

Firestore SDK의 `persistentLocalCache`로는 해결할 수 없다 — 일회성 `getDocs`는 서버에서 삭제된
문서를 SDK 캐시에서 퇴거시키지 않아 "유령 문서"가 영원히 남고, 삭제 감지용 개수 대조가 영원히
어긋난다([src/lib/monthCache.ts](../../src/lib/monthCache.ts) 상단 주석).

## 결정

전면 전환 대신 **단계적으로** 도입하고, 단계마다 프로덕션 read 그래프를 관찰한 뒤 다음 단계를
진행한다. 모든 실패 경로는 기존 동작(전체 페치)으로 수렴해야 한다.

**Phase 0-1 (적용 완료)** — 커스텀 IndexedDB 월 캐시 + 워터마크 델타 동기화:

- [src/lib/monthCache.ts](../../src/lib/monthCache.ts) — 월 단위 IndexedDB 스토어
  (키 `${col}|${orgId}|${yearMonth}`, 서버 `updatedAt` 워터마크·`lastFullSyncAt`·스키마 버전).
- [src/lib/firestore/monthlySync.ts](../../src/lib/firestore/monthlySync.ts) `syncMonth` — 진입당
  「updatedAt > 워터마크(5분 중첩)」 델타 쿼리 + `getCountFromServer` 개수 대조로 삭제 감지 +
  7일 주기 전체 재대조. 킬 스위치(`MONTH_DELTA_SYNC_ENABLED`) 포함. IndexedDB 불가·Zod 파싱
  실패·인덱스 미생성(failed-precondition)·오프라인 등 모든 실패는 전체 페치로 폴백.
- 연결 컬렉션: `activityPlans`(2026-06-12, `76b89b3`) → `activityRecords`(2026-07-01, `c6d33ef`).
  현재 델타 동기화 대상은 이 둘뿐이다.
- 보완 캐시(별도 계층): [src/lib/localCache.ts](../../src/lib/localCache.ts) — 인메모리 TTL +
  single-flight + prefix 무효화 구독(계획틀 수정 → 소비 화면 즉시 refetch),
  [src/lib/prefetchMonthlyData.ts](../../src/lib/prefetchMonthlyData.ts) — 대시보드 체류 중 유휴
  시점에 당월 데이터를 미리 받아 메모리 스냅샷(SWR)을 데워두는 프리페치 (세션당 기관×월 1회).

**이후 단계 (보류)** — 나머지 월 데이터 블록(beneficiaries·classMatchings·vouchers 등
`fetchMonthlyOrgData`의 다른 컬렉션)으로의 델타 확장. 프로덕션 read 그래프에서 Phase 0-1 효과를
관찰한 뒤 재확인하기로 하고 의도적으로 멈췄다.

## 현재 상태

- `activityPlans`·`activityRecords` 월 조회가 `syncMonth`를 탄다 — 재진입 시 「변경분 + 집계
  약간」(5천 건 기준 ~5-6 read)만 읽는다. 복합 인덱스 `orgId ASC, date ASC, updatedAt ASC`
  (firestore.indexes.json)가 전제이며, 없으면 전체 페치로 폴백해 기능은 유지되고 비용만 회귀한다.
- 캐시를 우회해야 하는 mutation(삭제·교체·엑셀 업로드 등)은 월 캐시 퇴거 훅을 호출한다
  ([src/lib/firestore/activityPlans.ts](../../src/lib/firestore/activityPlans.ts) 참고).

## 남은 작업 / 주의

- **확장 재개 조건**: 프로덕션 Firestore Usage 그래프에서 Phase 0-1 절감 효과 확인 후, 나머지
  월 데이터 블록 확장 여부를 재평가한다.
- 새 컬렉션을 `syncMonth`에 연결할 때는 ① 복합 인덱스 추가, ② 해당 컬렉션의 모든 쓰기 경로에
  캐시 퇴거 훅, ③ 문서에 서버 `updatedAt` 세팅이 빠짐없이 되는지(워터마크의 전제)를 확인할 것.
- 문제 발생 시 `MONTH_DELTA_SYNC_ENABLED = false`로 즉시 전체 페치 동작으로 되돌릴 수 있다.
