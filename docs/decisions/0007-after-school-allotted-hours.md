# ADR-0007: 방과후 월 배정시간 66시간 기준 전환 + 시비 진입점 제거

- **상태**: Accepted
- **날짜**: 2026-07-30

## 맥락

이 앱은 **장애인 활동지원** 기록관리에서 출발해 **장애청소년 방과후활동서비스**로 전환됐다.
도메인 이름·서식 제목은 방과후로 바뀌었지만, 배정시간 모델은 활동지원 제도를 그대로 물려받은
상태였다:

- 당사자 등록·수정 폼의 월 배정시간이 **132/176 두 값만 있는 고정 `select`** — 결과적으로
  등록된 당사자 전원이 132시간으로 저장돼 있었다.
- 인쇄 미리보기·엑셀의 수급시간 칸이 `■ 월 132시간 / □ 월 176시간` **이중 체크박스**였다.
- **시비(시 추가급여)** 전체 스택 — 기관 설정의 기본시간 이력·그룹형태 단가표([ADR-0004](0004-city-group-type-settlement.md)),
  당사자별 신청, 월별 적용 토글, 통계 시비 정산표, 시비 전용 엑셀·인쇄 서식.

실제 방과후활동서비스 서식(`2025년 활동계획서 기록지_방과후`)을 대조하니 수급시간 칸은
**`■ 월 66시간` 단일 항목**이고 시비 칸 자체가 없었다. 방과후에는 시비 제도가 없다.

## 결정

1. **월 배정시간은 자유 입력 + 기관 기본값** — `select` 를 `type="number"` 로 바꾸고,
   신규 등록 시 채워지는 초기값을 기관 설정 `organization.defaultAllottedHours` 에서 가져온다.
   미설정 시 폴백은 `DEFAULT_ALLOTTED_HOURS = 66` ([src/schemas/beneficiary.ts](../../src/schemas/beneficiary.ts)).
   설정 UI: [DefaultAllottedHoursSection.tsx](../../src/components/admin/Settings/DefaultAllottedHoursSection.tsx).

2. **기관 설정에는 `effectiveFrom` 이력을 두지 않는다** — 시비 기본시간·인정결제 기준·시비 단가표가
   모두 이력형이라 그대로 미러하고 싶어지지만, 저것들은 "정산의 진실"이라 소급 변경이 금지돼야 하는
   값이다. 배정시간의 월별 진실은 이미 `beneficiary.history[].allottedHours` 가 갖고 있고
   ([getBeneficiaryHoursForMonth](../../src/lib/beneficiaryUtils.ts)), 기관 설정은 **입력 기본값**일 뿐이다.
   이력을 두면 같은 사실을 두 군데서 관리하게 되고 어느 쪽이 이기는지 모호해진다.
   → 기관 설정 값을 바꿔도 기존 당사자·과거 기록지에는 **소급되지 않는다**(의도된 동작).

3. **서식은 실제 값을 찍는다** — `■ 월 {allottedHours}시간` 단일 행.
   체크박스 방식은 배정시간이 132/176이 아닐 때 양쪽 모두 빈 칸으로 출력되는 문제가 있었고,
   설정값이 바뀌어도 안 깨지도록 값을 직접 렌더한다.
   적용 위치: [printViewParts.tsx](../../src/components/admin/MonthlyActivity/printViewParts.tsx)
   `NationalSummaryTable`(기록지·계획지 공통), [nationalActivityRecordExcel.ts](../../src/lib/excel/nationalActivityRecordExcel.ts).
   **총 계획시간(`월 ( N )시간`)은 그대로** — 배정시간이 아니라 계획 활동시간의 합이며 서식과 일치한다.

4. **시비는 삭제가 아니라 진입점 제거** — 시비 스택은 설정→당사자→월별 토글→정산표→엑셀까지
   5개 레이어에 걸쳐 있어 전면 삭제는 위험 대비 이득이 없다. 대신 도달 경로만 끊었다:
   - 설정: `ScheduleSettingsManager` 에서 `CityHoursSection`·`CityGroupTypeSection` 렌더 제거
   - 당사자: 등록·추가정보 폼의 시비 체크박스·그룹형태 select·표시 셀, 상세 패널의 시비 타임라인 제거
   - 통계: `AnalyticsDashboard` 의 시비 정산표 제거
   - 인쇄/엑셀: 계획지의 시비 표기(`allottedHoursExtra`) 제거

   남아 있는 것(도달 불가): `cityHoursSettings`·`cityGroupTypeSettings` CRUD·훅·타입,
   `computeCityReportData`, `aggregateCitySettlement`, `cityActivityRecordExcel`,
   `MonthlyActivityPrintView` 의 시비 분기(`isCity = !!cityReportData` 는 항상 false),
   `ClassMatching/BeneficiaryEditModal` 의 시비 블록(`cityHoursForMonth !== null` 가드로 비표시),
   그리고 `beneficiary.cityHours`·`history[].cityHours` 필드(기존 문서 보존).

5. **기존 데이터는 66으로 소급** — 신규 서비스라 과거 출력물 보존 요구가 없어, 문서 필드와
   **이력 배열 전체**의 132·176을 66으로 되돌린다.
   스크립트: [scripts/migrate-allotted-hours-66.ts](../../scripts/migrate-allotted-hours-66.ts)
   (`migrate-template.ts` 안전장치 사용 — 에뮬레이터 드라이런 기본, 프로덕션 2중 컨펌).

## 현재 상태

앱 코드·서식·문서 반영 완료. **마이그레이션 스크립트는 프로덕션에 아직 실행하지 않았다** —
`npm run db-export` 백업 후 실행해야 기존 당사자의 132시간이 66으로 바뀐다.

## 곁가지: Node 스크립트가 전부 실행 불가였던 문제

작업 중 `scripts/` 의 firebase-admin 스크립트 **6개 전부가 한 번도 실행될 수 없는 상태**임을 발견해
함께 고쳤다. 이 저장소는 ESM(`"type": "module"`)이라 `firebase-admin` 루트의 default·네임스페이스
export 에 `.firestore`/`.auth`/`.apps`/`.credential` 이 **없다**(app 네임스페이스만 노출).
따라서 `admin.firestore()` 는 모듈 로드 시점에 `TypeError: admin.firestore is not a function` 으로
죽는다. 타입 검사로는 잡히지 않는다 — `.d.ts` 에는 해당 네임스페이스가 선언돼 있기 때문이다.

- 런타임 API 를 `firebase-admin/app`·`firebase-admin/firestore`·`firebase-admin/auth` 서브패스에서
  가져오도록 전부 교체. 기본 임포트는 타입 전용(`import type`)으로만 남긴다.
- `migrateLegacyData.ts` 는 추가로 CJS 전용 `require.main === module` 판별식을 쓰고 있어 본문이
  아예 실행되지 않았다 → `import.meta.url` 기반으로 교체.
- **재발 방지**: `eslint.config.js` 에 `scripts/**` 스코프로
  `@typescript-eslint/no-restricted-imports` 를 추가해 `firebase-admin` 루트 **값** import 를 막는다
  (`allowTypeImports: true` 라 타입 import 는 통과).
- `DEFAULT_ALLOTTED_HOURS` 는 의존성 없는 [src/constants/allottedHours.ts](../../src/constants/allottedHours.ts)
  에 둔다 — `src/schemas/*` 는 `src/lib/sentry.ts` 를 거쳐 `import.meta.env` 에 닿아 Node 에서 죽는다.

## 남은 작업 / 주의

- **프로덕션 마이그레이션 미실행**: 실행 전까지 기존 당사자는 132시간으로 표시된다.
  신규 등록만 66이 기본값이다.
- **시비 죽은 코드**: 위 4번 목록은 도달 불가 상태로 남아 있다. 정리하려면 별도 작업으로 진행하되,
  제도가 다시 생길 가능성이 없는지 먼저 확인할 것 —
  재도입 판단 기준은 [do-not-reintroduce R11](../../.agent/rules/do-not-reintroduce.md).
- **`useAnalyticsDashboard` 의 `citySettlement`** 는 계속 계산되지만 소비처가 없다.
  당사자에게 시비 그룹형태가 없으면 항상 빈 배열이라 비용은 무시할 수준.
