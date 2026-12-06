---
description: 월별 활동 보고서(MonthlyActivity) 관련 컴포넌트·훅·계산 로직 작성 가이드. 월별 보고서, 시비/자부담 계산, 인쇄 뷰를 수정할 때 반드시 참고한다.
---

# 📋 월별 활동 보고서 컨벤션

> 📖 **도메인 SSoT**: [docs/활동기록지_운영가이드.md](../../docs/활동기록지_운영가이드.md) — 출력지의 각 칸이 어느 데이터에서 오는지 박제한 기준 문서(운영 순서·칸↔데이터 매핑·자주 막히는 지점). 데이터 모델을 바꾸면 그 문서를 같이 갱신할 것.

## 1. 도메인 구조

진입 컴포넌트는 **`admin/` 루트**에, 나머지 조각은 `MonthlyActivity/` 폴더에 있다. 전체 파일 목록은 `ls src/components/admin/MonthlyActivity/`, `ls src/hooks/monthlyActivityReport/`로 직접 확인하고, 아래는 앵커 파일만 적는다.

```
components/admin/
├── MonthlyActivityReport.tsx            ← 진입 컴포넌트 (admin 루트에 위치 — MonthlyActivity/ 안 아님)
└── MonthlyActivity/
    ├── MonthlyActivityPrintView.tsx     ← 기록지 인쇄 뷰 (lazy import)
    ├── MonthlyReportReadinessPanel.tsx  ← 출력 준비 상태 점검 패널
    ├── PrintViewShell.tsx               ← 인쇄 미리보기 공통 골격 (A4·줌·인쇄/엑셀 버튼·인쇄용 CSS)
    └── printViewParts.tsx / printViewShared.ts ← 인쇄 뷰 공용 조각

hooks/
├── useMonthlyActivityReport.ts          ← 진입점 훅 (facade — hooks 루트에 위치)
└── monthlyActivityReport/
    ├── useMonthlyDataFetch.ts           ← Firestore 데이터 페치
    ├── useMonthlyCalculations.ts        ← 계산 훅 (아래 순수 로직 조합)
    ├── monthlyReportCalculations.ts     ← 보고서 계산 순수 로직
    ├── computeCityReportData.ts         ← 시비 적용·정산 데이터 계산
    ├── computeDailyRow.ts               ← 일별 행 계산
    ├── reportReadiness.ts               ← 출력 준비 점검 로직
    └── types.ts / utils.ts

lib/firestore/
├── beneficiaryMonthlyActivities.ts      ← 수급자 월별 활동 집계 CRUD (cityHoursEnabled 토글 포함)
├── cityHoursSettings.ts                 ← 시비 기본 시간 이력 (서브컬렉션)
└── activityRecords.ts                   ← 활동 기록 (원본 데이터)
```

---

## 2. 월 선택 및 기본값 규칙

- 기준 월 상태는 `useMonthlyActivityReport.ts`의 `useState(new Date())` — **기본값은 현재 달**이다.
- 월 이동 UI는 네이티브 월 선택기(`MonthlyActivityReportHeader.tsx`)로 통일되어 있다 (◀/▶ 연속 이동 없음 → 중간 월 낭비 페칭 없음).
- 쿼리·집계에 쓰는 monthKey 형식: `'YYYY-MM'` (예: `'2026-05'`).

---

## 3. 시비(시비보조) 계산 규칙

| 용어 | 설명 |
|------|------|
| 시비(시비보조) | 지자체(시)가 지원하는 추가 활동 시간 |
| 국비 할당시간 | 수급자별 `allottedHours` |
| 시비 시간 | 활동기록 시간 중 **국비 할당시간 초과분** (초과분 없으면 시비 정산 제외) |

```typescript
// cityHoursSettings는 organizations의 서브컬렉션 — 월별 문서가 아니라 '적용 시작 월' 이력이다
// 경로: organizations/{orgId}/cityHoursSettings/{settingId}
//       (effectiveFrom: 'YYYY-MM', cityHours: number — src/types/cityHoursSetting.ts)
const settings = await getCityHoursSettings(orgId); // 이력 전체 반환 (월 파라미터 없음)

// 수급자별 월 적용 여부 = beneficiaryMonthlyActivities 문서의 cityHoursEnabled 토글.
// 토글 ON → 현재 월에 적용되는 cityHoursSettings 이력 값, 없으면 수급자 고정 cityHours 폴백.
// 선정·정산 로직: hooks/monthlyActivityReport/computeCityReportData.ts
```

> ⚠️ 시비 계산 로직은 **반드시 `useMonthlyCalculations.ts` + `computeCityReportData.ts` 등 순수 로직 파일에 집중**한다. 컴포넌트에서 직접 계산하지 않는다.

---

## 4. 인쇄 뷰 규칙

- 모든 인쇄 화면은 `PrintViewShell.tsx`를 골격으로 재사용한다. 출력은 **네이티브 브라우저 인쇄**(`window.print()` → 'PDF로 저장') — DOM 캡처(html2canvas) 금지 ([add-print-view](../skills/add-print-view/SKILL.md) 참고).
- 용지: A4 세로 (`@page { size: A4 portrait; margin: 10mm; }` — `PrintViewShell.tsx`의 인쇄용 `<style>`)
- 폰트: A4 문서 컨테이너에 `"Malgun Gothic", "Dotum"` 인라인 지정 (화면 앱 폰트는 Pretendard — 인쇄 문서만 별도)
- 다크모드 대응: 인쇄 시 `color-scheme: light` 강제 + 문서 영역만 `visibility` 로 노출 (`PrintViewShell.tsx`의 주석 참고 — 임의로 제거 금지)
- 요일 표시: `['일','월','화','수','목','금','토']` (한글)
- 인쇄 뷰는 화면 표시용 컴포넌트와 **반드시 분리**한다.

---

## 5. Firestore 쿼리 패턴

```typescript
// 선택 달의 첫날~마지막날 범위 (문자열 'YYYY-MM-DD' 기반)
const startDate = `${monthKey}-01`;   // '2026-05-01'
const endDate   = `${monthKey}-31`;   // '2026-05-31' (31일로 고정 — 없는 날짜는 무시됨)

const q = query(
    collection(db, 'activityRecords'),
    where('orgId', '==', orgId),           // ⚠️ 필드명: orgId (organizationId 아님)
    where('date', '>=', startDate),
    where('date', '<=', endDate),
    orderBy('date', 'asc')
);
```

> `orgId` + `date` 복합 인덱스가 `firestore.indexes.json`에 반드시 있어야 한다.
> Timestamp 기반 쿼리(`Timestamp.fromDate(...)`)는 이 프로젝트에서 **사용하지 않는다.**


---

## 6. 에이전트 지침

1. `cityHoursSettings`는 서브컬렉션이므로 쓰기 권한은 `isOrgAdmin(orgId)` 이상만 허용한다.
2. 수급자별 월 시비 적용 여부는 `beneficiaryMonthlyActivities`의 `cityHoursEnabled` 토글이다 (`src/types/beneficiaryMonthlyActivity.ts` — 선택적 필드).
3. PDF 내보내기는 `window.print()` 활용, Excel은 `lib/excel/` 도메인 파일(기록지: `lib/excel/activityRecord.ts`)의 함수를 사용한다 — `PrintViewShell`의 `onExportExcel`에서 동적 import.
4. 월별 데이터 로드 시 `orgId` + `date` 복합 인덱스 존재 여부를 확인한다 (§5 참고 — `activityRecords`의 격리 필드는 `orgId`).
