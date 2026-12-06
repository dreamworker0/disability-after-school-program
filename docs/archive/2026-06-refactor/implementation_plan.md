# 구현 계획서 (Implementation Plan) - 대규모 리팩토링 및 최적화

본 문서는 프로젝트의 대규모 리팩토링(성능 최적화, 코드 품질 개선, UI/UX 개선)을 안전하게 적용하기 위한 상세 계획입니다. 사용자의 검토와 승인 이후에 실제 수정 단계로 진입합니다.

---

## 1. R1. 성능 최적화 (성능 개선 및 Firestore 비용 절감)

### 1-1. React Component 메모이제이션 적용
* **대상 파일**:
  1. `src/components/admin/Beneficiary/BeneficiaryListItem.tsx`
  2. `src/components/admin/Employee/EmployeeList.tsx`
* **개선 방법**:
  * 각 파일 하단에 `React.memo` 또는 `memo`를 사용하여 컴포넌트를 감쌉니다.
  * 부모 컴포넌트(`EmployeePage.tsx`, `BeneficiaryPage.tsx` 등)로부터 전달받는 이벤트 핸들러(`onSelect`, `onDelete`, `onEdit` 등)에 `useCallback`이 적용되어 있는지 교차 검토하고, 누락된 콜백 함수에 `useCallback`을 씌워 불필요한 가상 DOM 재생성을 예방합니다.

### 1-2. Firestore Reads 비용 절감 (Local Cache 및 최적화)
* **대상 파일**:
  1. `src/hooks/firestore/useBeneficiaries.ts`
  2. `src/lib/firestore/activityRecords.ts`
* **개선 방법**:
  * `useBeneficiaries.ts`에서 `getBeneficiaries`를 매번 Firestore 서버에서 긁어오지 않도록 `localCache`를 활용하거나, 컴포넌트 생명주기 내 적절한 상태 관리를 통해 과도한 API 호출을 제어합니다.
  * `activityRecords.ts` 내 `getActivityRecordsByMonth` 및 `subscribeActivityRecordsByMonth`에서 캐시 수단(`localCache.ts`)이 제공하는 캐시 만료 시점(TTL) 및 캐시 적재 로직을 활용하여, 무분별하게 Firestore API Read 요금이 청구되지 않도록 수동 마운팅 시점 캐싱을 보장합니다.

---

## 2. R2. 코드 품질 및 클린 코드 (정적 안정성 및 컨벤션 준수)

### 2-1. any 타입 제거 및 구체적 타이핑
* **대상 파일**:
  1. `src/components/admin/Employee/EmployeeDetailPanel.tsx` (status: e.target.value as any) -> `status: e.target.value as UserStatus` 로 구체적 타입 변환
  2. `src/hooks/useActivityPlanManager.ts` (as any 제거 및 `{ program: ActivityPlanProgram }` 인터페이스 명시)
  3. `src/hooks/useAuth.tsx` (UserData 및 User 구조 매핑을 통한 Mocking typing 정상화)
  4. `src/components/payment/PaymentHistoryPage.tsx` (`PaymentData` 인터페이스 내 `createdAt: any;` -> `createdAt: Timestamp | Date | string;` 지정)
  5. `src/hooks/monthlyActivityReport/useMonthlyDownloads.ts` (`DownloadParams` 인터페이스 내 `reportData: any;` -> `reportData: MonthlyReportData;` 등으로 구체적인 스펙 매핑)

### 2-2. Zod 스키마와 TypeScript 인터페이스 통합
* **대상 파일**:
  1. `src/types/user.ts` & `src/schemas/user.ts`
  2. `src/types/organization.ts` & `src/schemas/organization.ts`
* **개선 방법**:
  * 기존에 두 개 파일로 이원화되어 있어 속성 수정 시 누락되기 쉬운 구조를, Zod 스키마를 선언한 뒤 `z.infer<typeof schema>` 방식을 통해 `src/types/` 파일에서 re-export하는 구조로 통일하여 단일 원천(Single Source of Truth)을 이룹니다.

### 2-3. D10 조직 격리 보안 정책 준수
* **대상 파일**:
  1. `src/lib/firestore/users.ts`
* **개선 방법**:
  * `getOrgMemberCounts` 함수가 `collection(db, 'users')` 전체를 `getDocs`로 한 번에 조회하는 것은 다중 테넌트 격리 아키텍처에 위배됩니다.
  * `organizationId`를 파라미터로 명시적으로 받아 특정 조직의 카운트만 가져오는 `getOrgMemberCount(orgId)` 구조로 변경하고, 이를 위해 `getCountFromServer()` 메커니즘을 사용해 불필요한 Document reads를 최소화합니다.

---

## 3. R3. UI/UX 및 디자인 개선 (다크 모드 보완 및 모바일 접근성)

### 3-1. 다크 모드(dark:) 처리 보완
* **대상 파일**:
  1. `src/components/auth/InviteCodePage.tsx` (`bg-green-100`에 대응하여 `dark:bg-green-950/40`, `dark:text-green-300` 보완)
  2. `src/components/employee/MyRecords.tsx` (Badge 성격의 초록색 배경/글자를 공통 UI 배지 스타일 `badge-success`로 전환하여 전역 테마 적용 연동)
  3. `src/components/admin/MonthlyActivity/MonthlyActivityPlanPrintView.tsx` & `MonthlyActivityPrintView.tsx` (화면 렌더링 시 브라우저 다크모드 하에서 표 구조가 검게 깨지거나 불투명한 부분 정비)

### 3-2. 모바일 터치 타겟 (최소 48px) 만족
* **대상 파일**:
  1. `src/components/employee/TodayDashboard/GroupTabs.tsx` (탭 선택 영역의 최소 높이 확보 및 터치 패딩 증대)
  2. `src/components/employee/TodayDashboard/BeneficiaryList.tsx` (기록 추가, 편집, 삭제 대화형 버튼 크기 `min-h-[48px]`, `min-w-[48px]` 스타일 확보)

---

## 4. 검증 및 빌드 절차 (안정성 검증)

각 코드가 수정된 후, `.agent/rules/pre-commit.md` 및 `AGENTS.md` 지침에 따라 아래 검증 파이프라인을 실행합니다:
1. `npm run lint` - 경고 및 에러 0건 유지
2. `npx tsc --noEmit` - TypeScript 빌드 시 컴파일 경고 없음 확인
3. `npm run build` - Webpack/Vite 정상 번들링 통과
4. `npm run test` - 모든 유닛/통합 테스트 리그레션 차단

---
**검토 요청**: 상기 기술된 리팩토링 구현 방향과 대상 파일들이 요구사항에 부합하는지 검토 부탁드립니다.
승인을 주시면, 실제 구현을 담당할 Worker 에이전트를 배치하여 안전하게 코드 수정을 시작하겠습니다.
