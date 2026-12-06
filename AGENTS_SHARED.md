# 에이전트 공유 규칙 (Antigravity + Claude Code)

> 이 문서는 **Antigravity**와 **Claude Code** 양쪽 에이전트가 모두 참조하는 공유 규칙이다.
> 각 에이전트의 전용 설정은 별도로 관리된다:
> - **Antigravity**: `.agent/agents.md` → `.agent/rules/` → `.agent/skills/` → `.agent/workflows/`
> - **Claude Code**: `CLAUDE.md` → `.claude/skills/` (+ 세션 간 자동 메모리는 사용자 홈 `~/.claude/projects/<이 프로젝트>/memory/`)
>
> 문서↔디스크 정합성은 `npm run check:agent-docs`가 CI·프리커밋에서 강제한다.

---

## 1. 절대 금지 (Don'ts) — 핵심 8개

아래 규칙은 에이전트 종류에 관계없이 **반드시 준수**한다.

| # | 금지 항목 | 대안 | 상세 |
|---|----------|------|------|
| S1 | 컴포넌트 내부에서 Firestore 직접 호출 | `src/lib/firestore/{domain}.ts`에 함수 작성 후 import | [coding-conventions §3.1](.agent/rules/coding-conventions.md) |
| S2 | 조직 격리 필드 없는 Firestore 쿼리 | `orgId` 또는 `organizationId` (컬렉션별 상이) 필수 포함 | [coding-conventions §3.3](.agent/rules/coding-conventions.md) |
| S3 | 프론트엔드 UI 가림만으로 권한 제어 | 백엔드(Rules/Functions)에서 반드시 재검증 | [role-based-access](.agent/rules/role-based-access.md) |
| S4 | Firestore 데이터 `as` 단언만으로 바인딩 | Zod `safeParse()` 또는 `.catch()` 폴백 필수 | [AI_RULES.md](AI_RULES.md) Rule 1 |
| S5 | 403/permission-denied에서 강제 로그아웃 | 토큰 갱신 시도 → 사용자에게 UI 피드백 | [AI_RULES.md](AI_RULES.md) Rule 2 |
| S6 | `window.alert/confirm/prompt` 사용 | `useConfirm()` / `useToast()` / `src/lib/toast` | ESLint `no-restricted-globals` |
| S7 | 시크릿(API키 등) 코드 하드코딩 | `.env` 또는 환경변수로 관리 | [secure-coding-guidelines](.agent/rules/secure-coding-guidelines.md) |
| S8 | 과거 사고로 제거된 항목 재도입 (html2pdf, `includeAssets`, OCR `minInstances`, 원본 `xlsx` 등) | 재도입 금지 목록 대조 후 대안 사용 | [do-not-reintroduce](.agent/rules/do-not-reintroduce.md) |

---

## 2. 기술 스택

| 영역 | 기술 | 버전 | 비고 |
|------|------|------|------|
| Frontend | React + TypeScript | 19 | 함수 컴포넌트 + Hooks만 |
| Styling | TailwindCSS | v4 | CSS-first, `@theme` in `index.css` |
| State | Zustand | v5 | 전역 UI 상태만, 도메인 데이터는 훅 |
| Routing | React Router | v7 | — |
| Backend | Firebase | v9+ Modular SDK | Auth, Firestore, Functions, Storage |
| Functions | Cloud Functions | v7 (2nd gen, ESM) | Node 22, 리전 `asia-northeast3` |
| Build | Vite | — | HMR, ESM, 분할 엔트리 (`build`가 `npx cap copy` 포함) |
| Native | Capacitor | v8 | Android/iOS 래퍼 (`capacitor.config.ts`) |
| Test | Vitest + Playwright | — | jsdom, E2E emulator 지원 |

---

## 3. 데이터 접근 패턴

```
React 컴포넌트
  └─ 커스텀 훅 (src/hooks/{domain}/)
       └─ CRUD 함수 (src/lib/firestore/{domain}.ts)
            └─ Firebase Firestore SDK
```

- **CRUD 함수**: 도메인별 파일에 집중 → `index.ts`에서 re-export
- **실시간 구독**: `onSnapshot` 사용 시 반드시 `useEffect` cleanup에서 `unsubscribe()`
- **비정규화**: JOIN 방지를 위해 이름 등을 문서에 함께 저장

---

## 4. 조직 격리 필드 대조표

| 필드명 = `orgId` | 필드명 = `organizationId` |
|---|---|
| `activityRecords`, `activityPlans`, `beneficiaries`, `programs`, `groups`, `voucherPayments`, `beneficiaryMonthlyActivities` | `organizations`, `users`, `classMatchings` |

> 새 컬렉션은 가급적 `orgId`로 통일한다.

---

## 5. UI 공통 규칙

- **색상**: 커스텀 토큰만 사용 (`primary-*`, `accent-*`, `surface-*`)
- **다크 모드**: 인라인 색상 시 반드시 `dark:` 변형 페어링
- **접근성**: 모든 인터랙티브 요소에 `aria-label` / `role` 속성 확보 (장애인 서비스 앱)
- **터치 타겟**: 최소 48px
- **토스트**: 컴포넌트 내 `useToast()`, React 밖(유틸리티)은 `src/lib/toast` (`react-hot-toast`는 제거됨 — 재설치 금지)
- **확인 다이얼로그**: `useConfirm()` 훅

---

## 6. 작업별 참조 스킬

아래 스킬은 `.agent/skills/{name}/SKILL.md`에 위치한다.
비일상적 작업을 수행하기 전에 해당 스킬을 먼저 읽는다.

| 카테고리 | 작업 | 스킬 |
|---------|------|------|
| **코어** | 컴포넌트 추가 | `add-component` |
| | 커스텀 훅 추가 | `add-hook` |
| | Zod 검증·안전 파싱 | `advanced-zod-error-handling` |
| | 테스트 작성 | `write-test` |
| **Firebase** | Cloud Function 추가 | `add-cloud-function` |
| | Firestore 스키마 변경 | `modify-firestore-schema` |
| | 서브컬렉션 추가 | `handle-firestore-subcollection` |
| | 쿼리 최적화 | `firestore-query-optimization` |
| **UI** | 다크 모드 점검 | `dark-mode-audit` |
| | 설정 UI 패턴 | `settings-ui` |
| | 인쇄 뷰 추가 | `add-print-view` |
| **데이터** | 데이터 마이그레이션 | `data-migration-script` |
| | Excel 내보내기 | `add-export-feature` |
| | Storage 파일 업로드 | `add-storage-upload` |
| **인프라** | Sentry/AppCheck 필터 | `handle-sentry-and-appcheck` |
| | Auth 안정성 | `handle-firebase-auth-stability` |
| | 카카오 알림톡 | `add-alimtalk-template` |
| | 알림 (인앱 + FCM 푸시) | `add-notification` |
| **콘텐츠** | 랜딩·FAQ·업데이트 소식 갱신 | `update-service-content` |

---

## 7. 검증 파이프라인

코드 변경 후 아래 순서로 검증한다:

```
Step 1: npm run lint       (ESLint)
Step 2: npm run type-check (tsc --noEmit)
Step 3: npm run build      (프로덕션 빌드)
Step 4: npm test           (변경 관련 테스트)
```

- `.md`, `.json`, `.agent/` 변경은 검증 생략
- 2회 재시도 후 실패 시 사용자에게 보고
