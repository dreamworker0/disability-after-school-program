# ADR-0004: 시비 그룹형태(단가) 설정 + 통계 시비 정산표

- **상태**: Superseded — 2026-07-30 [ADR-0007](0007-after-school-allotted-hours.md) 로 대체 (방과후활동서비스에는 시비 제도가 없어 진입점 제거)
- **날짜**: 2026-07-02 (PR #65·#66 머지·배포)

## 맥락

시비(시 추가급여)는 그룹 형태(예: '2인', '3인', '집중서비스-1인')에 따라 **시간당 단가가 다르고
매년 상승**한다. 기존 통계 대시보드에는 국비(바우처 결제 기준) 정산표만 있었고, 시비 정산은
앱 밖에서 수기로 계산해야 했다. 한편 기관 설정에는 이미 `effectiveFrom`(YYYY-MM) 기반 이력
패턴이 두 개 존재했다 — 시비 기본시간 이력(`cityHoursSettings`)·인정결제 기준 이력
(`paymentThresholdSettings`).

## 결정

1. **단가표를 이력 서브컬렉션으로 관리** — `organizations/{orgId}/cityGroupTypeSettings/{settingId}`,
   문서당 `effectiveFrom` + `groupTypes[]`(label·unitPrice). 기존 이력 패턴을 그대로 미러한다.
   - 타입/선정 규칙: [src/types/cityGroupTypeSetting.ts](../../src/types/cityGroupTypeSetting.ts)
     (`getApplicableGroupTypeSetting` — `effectiveFrom <= 대상월` 중 최신)
   - CRUD: [src/lib/firestore/cityGroupTypeSettings.ts](../../src/lib/firestore/cityGroupTypeSettings.ts),
     훅: [src/hooks/useCityGroupTypeSettings.ts](../../src/hooks/useCityGroupTypeSettings.ts)
   - 규칙: `firestore.rules` — read `isOrgMember(orgId)`, write `isOrgAdmin(orgId)` (서브컬렉션은
     부모 `organizations/{orgId}` match 블록 안에 중첩)
2. **당사자별 그룹형태 지정** — `beneficiary.cityGroupType`(+월별 이력). 월 기준 유효값은
   [src/lib/beneficiaryUtils.ts](../../src/lib/beneficiaryUtils.ts) `getBeneficiaryHoursForMonth`가 반환한다.
3. **시비시간 = 활동기록의 국비 초과분** — `max(0, 해당 월 실제 활동기록 총시간 − 국비 배정시간)`.
   국비 정산표는 바우처 결제에서, **시비 정산표는 활동기록(activityRecords)에서** 산정한다.
   초과분이 없거나 그룹형태 미지정이면 표에서 제외. 시비 금액 = 시비시간 × 해당 월 단가.
4. **집계는 당사자 고유 id로 매칭** — 이름 매칭은 동명이인이 있으면 활동시간이 합산되어
   오정산되므로 `beneficiaryId` 기준으로 집계한다.
   집계 함수: [src/hooks/monthlyActivityReport/monthlyReportCalculations.ts](../../src/hooks/monthlyActivityReport/monthlyReportCalculations.ts)
   `aggregateCitySettlement`, 소비처: [src/hooks/useAnalyticsDashboard.ts](../../src/hooks/useAnalyticsDashboard.ts).

## 현재 상태

적용 완료 — 통계 대시보드에 당사자별 시비 정산표가 표시되고, 월별 활동기록지의 시비/국비 엑셀
내보내기까지 배포됐다.

- PR #65 (`923c2ff`, 2026-07-02): 설정 UI(`CityGroupTypeSection`)·서브컬렉션·정산표·테스트
  ([src/__tests__/hooks/monthlyActivityReport/aggregateCitySettlement.test.ts](../../src/__tests__/hooks/monthlyActivityReport/aggregateCitySettlement.test.ts))
- PR #66 (`46af2df`, 2026-07-02): 월별 활동기록지 엑셀 내보내기(시비/국비) + 인쇄 미리보기 엑셀저장
- 후속 fix (`3f72623`, 2026-07-02): 단가 입력 step-mismatch 검증 오류 수정

## 남은 작업 / 주의

- **단가 미설정 그룹형태는 0원 처리** — `getGroupTypeRate`가 null을 반환하면 정산표는 단가 0으로
  표시한다. 정산표에 0원 행이 보이면 해당 월의 단가표 설정 누락을 의심할 것.
- **국비 정산표는 여전히 이름 기반 매칭** — 바우처 결제 데이터에 `beneficiaryId`가 없어
  `aggregateBeneficiarySettlement`는 공백 제거 이름으로 묶는다. id 매칭은 시비 쪽에만 적용된
  상태이며, 국비 쪽 동명이인 한계는 [ADR-0003](0003-voucherpayments-parallel-paths.md)의
  바우처 도메인 부채와 함께 남아 있다.
