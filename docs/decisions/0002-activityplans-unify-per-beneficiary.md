# ADR-0002: activityPlans 이용자 단위 모델 통일

- **상태**: 진행 중 (1·2단계 완료, 3·4단계 남음)
- **날짜**: 드라이런 2026-06-02

## 맥락

`activityPlans`(활동계획) 문서가 **두 모델로 혼재**한다:

- **반 공통 문서** — `beneficiaryId` 없이 `group`·`program`·`timeSlot` 만 가진 문서(과거 일괄/공통 입력 산물).
- **이용자별 문서** — `beneficiaryId`(+`staffUid`, 시간 등)를 가진 문서(1:1 및 통일 방향).

스키마는 두 모델을 한 객체로 겸용한다 — [src/schemas/activityPlan.ts](../../src/schemas/activityPlan.ts) 에서 `group`,
`beneficiaryId`, `staffUid` 등이 전부 `nullish`. 혼재는 조회·집계 시 같은 활동이 두 형태로 잡히는 모호함을 낳는다.

## 결정

**이용자 단위 문서로 통일**한다. 반 공통 문서는 (date, group)의 반 구성원(`classMatchings`)을 따라
이용자별 문서로 fan-out 한 뒤 제거한다.

## 현재 상태

- **1·2단계 완료** — 마이그레이션 도구 작성·드라이런:
  - [scripts/migrate-activity-plans-dryrun.ts](../../scripts/migrate-activity-plans-dryrun.ts) (읽기 전용 영향 분석)
  - [scripts/migrate-activity-plans-execute.ts](../../scripts/migrate-activity-plans-execute.ts) (기본 DRY-RUN, `--execute` 시에만 쓰기. 멱등·원자적·백업·`migratedFrom` 추적, 고아 문서는 미변경)
  - [scripts/migrate-activity-plans-rollback.ts](../../scripts/migrate-activity-plans-rollback.ts)
- **새 입력 경로는 이미 이용자 단위로 통일** — [src/lib/firestore/activityPlans.ts](../../src/lib/firestore/activityPlans.ts) 의
  `upsertCommonSlotActivityPlansBatch`(이용자별 문서만 생성)·`uploadExcelActivityPlansBatch`(`beneficiaryId` 없으면 skip).

## 남은 작업

- **3단계 — 실제 마이그레이션 실행**: 테스트 기관 `--execute` 검증 후 전 기관 적용 (현재 드라이런까지만).
- **4단계 — 폴백 정리**: 마이그레이션 완료 후
  - `getActivityPlansByDateAndGroup`(activityPlans.ts)가 아직 반 공통 문서도 반환하므로 정리,
  - 최종적으로 스키마의 `beneficiaryId` 를 필수로 좁히는 것 검토.

> 참고: `.agent/skills/data-migration-script/SKILL.md` 의 예시 파일명(`migrate-legacy-activity-plans.js`)은
> 설명용 가상 경로이며, 이 작업의 실제 스크립트는 위 `migrate-activity-plans-*.ts` 3종이다.
