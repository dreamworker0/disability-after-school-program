---
name: firestore-query-optimization
description: Firestore 읽기 비용 방어 및 쿼리 최적화 가이드 — 서버측 필터링, 월 데이터 캐시 계층(monthlyOrgData·monthCache 델타 동기화), localCache 통계 패턴, computeDashboardStats 빈도 상향 금지(R8). 월 단위 데이터 조회·통계·대시보드 쿼리를 추가하거나 수정할 때 참고
---

# Firestore 읽기 비용 방어 & 쿼리 최적화 가이드

Firestore는 문서 읽기(read) 건수로 과금된다. 이 프로젝트는 **실제 읽기 폭증 사고**를 겪었고(아래 R8), 그 방어책으로 다층 캐시가 이미 구축되어 있다. 새 조회를 만들기 전에 **기존 캐시 계층을 먼저 타는지** 확인하는 것이 이 스킬의 핵심이다.

---

## ⛔ R8 — computeDashboardStats 빈도 상향 금지

> **과거 사고**: 시간당 대시보드 통계 풀스캔이 Firestore 읽기 폭증의 주범이었다.
> 매 실행이 `organizations`/`users`/`beneficiaries` 전체 + 최근 30일 `activityRecords` 등을
> 풀스캔한다(실행당 수만 read). 매시간 돌리면 이 스케줄러만으로 무료 읽기 한도(5만/일)를 초과한다.
>
> - 현행: **6시간 주기** (`functions/src/scheduler/computeDashboardStatsScheduler.ts`) — 이 주기를 좁히지 마라.
> - 로직: `functions/src/caching/computeDashboardStats.ts` → `system/dashboardStats` 등 3개 문서에 캐싱.
> - 즉시 갱신이 필요하면 superAdmin용 `refreshDashboardStats` onCall(`functions/src/caching/refreshDashboardStats.ts`)로 수동 갱신한다.
> - 근거: [do-not-reintroduce.md R8](../../rules/do-not-reintroduce.md)

---

## 1. 서버 사이드 데이터 필터링 (가장 기본)

클라이언트에서 전체를 받아 JavaScript `filter()`로 거르는 것은 금지 — 걸러낸 문서도 전부 과금된다. 항상 Firestore 쿼리 레벨에서 좁힌다.

**❌ Bad**
```typescript
// 전체 활동기록을 다 읽은 뒤 클라이언트에서 필터링 → 모든 문서 과금
const snap = await getDocs(collection(db, 'activityRecords'));
const monthRecords = snap.docs.filter(d => d.data().date.startsWith('2026-07'));
```

**✅ Good**
```typescript
// 서버 측에서 기관 + 월 범위로 좁혀서 질의
// ⚠️ activityRecords 의 org 필드명은 'orgId' ('organizationId' 아님 — 컬렉션별 상이, coding-conventions §3.3)
const q = query(
  collection(db, 'activityRecords'),
  where('orgId', '==', orgId),
  where('date', '>=', '2026-07-01'),
  where('date', '<=', '2026-07-31')
);
const snap = await getDocs(q);
```

**기간 제한 강제**: 관리자 화면이라도 무한정 커버리지 쿼리(전체 이력)를 작성하지 않는다. 월/연도 등 조회 범위를 항상 강제한다.

---

## 2. 월 단위 데이터 — 새 쿼리를 만들기 전에 기존 캐시 계층을 확인하라

활동기록/활동계획 등 "조직 × 월" 데이터는 이미 3단 방어가 구축되어 있다. **화면에서 직접 `getDocs`를 조립하는 것은 이 계층을 우회하는 회귀다.**

### 2-1. `monthlyOrgData` — 월 데이터 일괄 페칭의 표준 진입점

`src/lib/firestore/monthlyOrgData.ts`:

- `fetchMonthlyOrgData(orgId, yearMonth, options)` — `plans`/`records`/`beneficiaries`/`programs`/`vouchers` 등 **요청한 블록만** 단일 `Promise.all`로 병렬 페칭. 여러 화면이 같은 블록을 제각각 가져오던 중복을 제거한 계층이다.
- `peekMonthlyOrgData(...)` — 마지막 페칭 결과 메모리 스냅샷(SWR) 조회. 네트워크를 쓰지 않는다.
- `src/lib/prefetchMonthlyData.ts`의 `schedulePrefetchMonthlyData(orgId)` — 관리자가 대시보드에 머무는 동안 유휴 시점에 당월 데이터를 미리 데워, 활동기록지/계획 화면 첫 진입을 스냅샷 히트로 만든다 (세션당 기관×월 1회).

**지침**: 월 단위 데이터가 필요한 새 화면/기능은 개별 쿼리를 만들지 말고 `MonthlyOrgDataOptions`에서 필요한 블록을 요청한다. 새 데이터 블록이 필요하면 이 파일에 블록을 추가한다. 블록 구성을 바꿀 때는 `MONTHLY_REPORT_FETCH_OPTIONS`(prefetch가 쓰는 상수)와 어긋나지 않는지 확인 — 어긋나면 peek 미스로 프리페치가 무효가 된다.

### 2-2. `monthlySync.syncMonth` — 월 델타 동기화 (read 비용 절감의 핵심)

`src/lib/firestore/monthlySync.ts`의 `syncMonth<T>({ col, orgId, yearMonth, schema, fromDoc })`:

- 진입마다 월 전체 풀스캔(5,000+ read) 대신 **변경된 문서 + 집계 쿼리 몇 건**만 읽는다: IndexedDB 캐시 로드 → `updatedAt` 워터마크(5분 중첩) 델타 쿼리 → `getCountFromServer` 개수 대조로 삭제 감지(불일치 시 월 전체 재페치) → 7일 주기 전체 재대조.
- 모든 실패 경로(프라이빗 모드, Zod safeParse 실패, 인덱스 미생성, 오프라인)는 전체 페치로 수렴 — 기능은 깨지지 않고 비용만 회귀한다.
- 킬 스위치: `MONTH_DELTA_SYNC_ENABLED`.
- 현재 적용 컬렉션: `activityPlans`, `activityRecords` (각 `getActivityPlansByMonth`/`getActivityRecordsByMonth`가 내부에서 호출).
- **복합 인덱스 필요**: `orgId ASC, date ASC, updatedAt ASC` (firestore.indexes.json).
- 파생 API: `peekMonthCache(...)` — 서버 조회 없이 IDB 캐시만 읽는 콜드 로딩 첫페인트용(`opts.fromCache` 경로가 사용, 미스 시 SDK `getDocsFromCache` 폴백). `syncMonthWithMeta(...)` — 워터마크를 함께 반환, 하이브리드 리스너 전용.
- **하이브리드 실시간 리스너**: `subscribeActivityRecordsByMonth`는 월 전체 onSnapshot 대신 「syncMonth 첫 그리기 + `updatedAt > 워터마크` 좁은 onSnapshot(추가·수정 실시간) + 삭제는 localCache 무효화 구독(같은 기기)·주기 재대조(타기기, 5분/탭 복귀)」로 동작한다. 실패 시 레거시 풀 리스너로 자동 폴백. 새 월 스코프 리스너가 필요하면 이 패턴을 따른다.

저장소는 `src/lib/monthCache.ts` (Firestore SDK 캐시가 아닌 자체 IndexedDB — SDK persistentLocalCache는 삭제 문서를 퇴거시키지 않아 "유령 문서"가 남기 때문):

- `getMonth`/`setMonth(col, orgId, yearMonth, entry)` — 엔트리는 `{ docs, watermark, lastFullSyncAt, schemaVersion }`
- `removeIds`/`removeIdEverywhere`/`dropMonths` — **뮤테이션 후 캐시 정리 훅**. 삭제/대량 변경을 구현하면 반드시 호출한다 (예: `src/lib/firestore/activityPlans.ts`). 신규 문서는 다음 델타가 자동으로 잡는다.
- 모든 연산은 실패 시 조용히 no-op — 캐시는 항상 선택적 최적화.

**지침**: 새 컬렉션이 "조직 × 월" 스코프로 반복 대량 조회된다면 `syncMonth` 적용을 검토한다 (스키마 safeParse + 복합 인덱스 + 뮤테이션 훅 3종 세트까지).

### 2-3. `localCache` — 인메모리 TTL 캐시 (목록·통계)

`src/lib/localCache.ts`의 `localCache` 싱글턴:

- `getOrFetch(key, fetcher, ttlMs = 60000)` — TTL 내 재요청은 메모리 히트, 동시 요청은 single-flight로 fetcher 중복 실행(=중복 풀스캔) 방지.
- `invalidate(key)` / `invalidatePrefix(prefix)` — **생성·수정·삭제 후 반드시 호출** (예: `activityRecords_` prefix).
- `subscribe(prefix, cb)` — 다른 화면의 뮤테이션으로 인한 무효화를 마운트된 화면이 즉시 감지해 refetch (useEffect cleanup에서 해제).

실사용 예: `src/lib/firestore/beneficiaries.ts`·`activityRecords.ts`·`programs.ts` 등 CRUD 헬퍼의 목록 조회, 바우처 전체 기간 통계(`src/hooks/useVoucherUpload.ts`의 `voucherAllTimeStats_${orgId}` — 통계처럼 비싼 집계 조회를 캐싱하는 표준 패턴).

---

## 3. 일괄 쓰기는 `writeBatch`

여러 문서를 동시에 수정/삭제할 때 `Promise.all` + 개별 호출 대신 `writeBatch`로 원자성과 네트워크 왕복을 최적화한다.

```typescript
import { writeBatch, doc } from 'firebase/firestore';
import { db } from '../firebase';

export async function deleteActivityRecords(ids: string[]) {
  const batch = writeBatch(db);
  ids.forEach(id => {
    batch.delete(doc(db, 'activityRecords', id));
  });
  await batch.commit(); // 한 번의 네트워크 요청으로 처리 (배치당 최대 500 연산)
}
```

쓰기 후에는 §2-2(monthCache 훅)·§2-3(localCache invalidate)의 캐시 무효화를 잊지 않는다.

---

## 4. 흩어진 병렬 쿼리 회피 + 백엔드 집계

- 화면마다 제각각 여러 컬렉션을 `Promise.all`로 긁는 패턴을 만들지 않는다 (과거 9개 병렬 쿼리로 read 폭증 사례). 월 데이터는 §2-1 `monthlyOrgData`가 이미 "한 곳에서 한 번의 병렬 페칭"으로 일원화했다 — 그 안에 블록을 추가하는 것이 정답이다.
- 여러 컬렉션을 조인하는 전역 집계(슈퍼관리자 대시보드 등)는 클라이언트에서 계산하지 말고 Cloud Function 배치가 단일 문서에 캐싱한 것을 1 read로 소비한다 (§R8의 `computeDashboardStats` 패턴). 단, **스케줄 빈도 상향은 금지** — 실시간성이 필요하면 델타 캐시 방식으로 설계한다.

---

## 5. 체크리스트 (새 조회/쿼리 추가 시)

1. [ ] 쿼리 레벨에서 `orgId`(또는 컬렉션별 org 필드) + 기간으로 좁혔는가?
2. [ ] 월 단위 데이터라면 직접 쿼리 대신 `monthlyOrgData` 블록을 탔는가?
3. [ ] 비싼 목록/통계 조회라면 `localCache.getOrFetch`로 감쌌고, 관련 뮤테이션이 `invalidate`를 호출하는가?
4. [ ] `activityPlans`/`activityRecords` 뮤테이션이라면 monthCache 정리 훅(`removeIds`/`dropMonths`)을 호출했는가?
5. [ ] 스케줄러/트리거의 실행 빈도를 올리는 변경이라면 [do-not-reintroduce.md](../../rules/do-not-reintroduce.md)와 대조했는가?
