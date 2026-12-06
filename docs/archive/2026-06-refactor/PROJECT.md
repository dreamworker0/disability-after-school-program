# Project: Disability Weekly Activity Record Management - Refactoring & Optimization

## Architecture
- **프론트엔드**: Vite 8 + React 19 + TypeScript 5.9
- **상태 관리**: Zustand (글로벌 UI 상태) - 셀렉터 방식 최적화 대상
- **데이터베이스**: Cloud Firestore
  - `activityPlans` 데이터 모델: 기존 반 공통(group 기반, beneficiaryId 없음) 모델에서 이용자 단위(beneficiaryId 포함) 모델로 일원화
  - 바우처 대조 검수 화면 진입점: ActivityRecordModal.tsx

## Code Layout
- `src/components/employee/TodayDashboard/BeneficiaryList.tsx` - 직원 화면 이용자 일정 조회 및 마일리 설정
- `src/components/admin/ActivityPlan/ActivityPlanCalendar.tsx` - 관리자 활동계획 달력
- `src/hooks/useActivityPlanManager.ts` - 활동계획 비즈니스 로직 훅
- `src/components/admin/ActivityRecordModal.tsx` - 바우처 대조 검수 메뉴 진입점 버튼이 있는 모달
- `src/store/` - Zustand 글로벌 상태 스토어들
- `scripts/migrate-activity-plans-execute.ts` - activityPlans 데이터 모델 마이그레이션 실행 스크립트

## Milestones
| # | Name | Scope | Dependencies | Status |
|---|------|-------|-------------|--------|
| M1 | activityPlans 3단계 마이그레이션 | scripts/migrate-activity-plans-execute.ts 실행하여 공통 계획을 이용자별 계획으로 fan-out 및 기존 공통 문서 제거 | None | DONE |
| M2 | activityPlans 4단계 폴백 조회 및 legacy 템플릿 제거 | BeneficiaryList.tsx, ActivityPlanCalendar.tsx, useActivityPlanManager.ts에서 !beneficiaryId 폴백 조회 분기 및 __legacy__ 제거 | M1 | DONE |
| M3 | 바우처 검수 진입점 라벨 정합성 개선 | ActivityRecordModal.tsx 내 버튼 라벨 변경 ("바우처 대조 검수 메뉴로 이동") | None | DONE |
| M4 | Zustand 글로벌 상태 구독 최적화 | src/store/ 하위 스토어 호출부의 셀렉터 방식 준수 여부 점검 및 최적화 | None | DONE |
| M5 | 정적 코드 클린업 및 검증 파이프라인 통과 | 미사용 코드 정리, 린트, 타입체크, 빌드, 단위 테스트 100% 통과 | M1, M2, M3, M4 | DONE |

## Interface Contracts
- **`activityPlans` 컬렉션**: `beneficiaryId` 필드가 필수로 포함되어야 하며, 반 공통 조회가 불필요해짐.
