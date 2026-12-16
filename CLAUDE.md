# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

> **First, read [AGENTS_SHARED.md](AGENTS_SHARED.md)** — cross-agent shared rules (prohibitions S1–S8, tech stack, data patterns) that apply to both Antigravity and Claude Code.
> **Then, read [.agent/agents.md](.agent/agents.md)** — the project's agent constitution (D1~D20 prohibitions and conflict-resolution priority). It is the authoritative entry point; this file is a quick orientation that links into it.
> **Before restoring "missing" code or re-adding a library, check [.agent/rules/do-not-reintroduce.md](.agent/rules/do-not-reintroduce.md)** — things deliberately removed after real incidents (R1~R20).

## Project

장애청소년 방과후 교실 기록관리 시스템 (PWA) — multi-tenant web app for social welfare organizations to manage disability activity support records, weekly/monthly plans, OCR-driven org verification, and Kakao alimtalk/FCM notifications. Frontend is Vite + React 19 + TS; backend is Firebase (Firestore, Auth, Cloud Functions ESM on Node 24, Storage, Hosting).

## Commands

Run from repo root unless noted. Node 24 is required (`fnm use 24`).

| Command | Purpose |
|---|---|
| `npm run dev` | Vite dev server at localhost:5173 |
| `npm run build` | Production build (pre: `generate-sw-config.ts`; then `npx cap copy` for Capacitor; post: `check-bundle-size.ts`) |
| `npm run lint` | ESLint (flat config in `eslint.config.js`); enforces `no-explicit-any` and `no-restricted-globals` for `alert`/`confirm`/`prompt` |
| `npm run type-check` | `tsc --noEmit` |
| `npm test` | Vitest unit tests (jsdom) |
| `npm run test:e2e` | Playwright (mock 인증, 비로그인 화면 위주) |
| `npm run test:e2e:emulator` | Playwright + Firebase Auth/Firestore 에뮬레이터 — 실제 인증·rules·실데이터 플로우 (`e2e/emulator/README.md` 참고) |
| `npm run test:rules` | Firestore security rules unit tests (`npm run test:rules:ci` wraps in emulator) |
| `npm run check:agent-docs` | Agent docs/skills sync check (also runs in CI + pre-commit) — keeps `.agent/`·CLAUDE.md·skill tables aligned with disk |
| `npm run audit` / `health` / `db-export` / `db-seed` | Custom `tsx scripts/*.ts` utilities |
| `npm run sync:public` | Dry-run sync of `origin/master` to the public, history-free repo `dreamworker0/disability-after-school-program` (`-- --push` to publish). **This repo itself must never be made public** — see `OPERATIONS.md` §5.4 |
| `cd functions && npm test` | Jest (ts-jest) for Cloud Functions; emulator tests run separately via `npm run test:emulator` |
| `cd functions && npm run build` | Compile Functions TS → `functions/lib/` (prebuild `functions/scripts/sync-shared.mjs` copies `faqData`·`legalVersions`·`beneficiaryReferences`·`miniMarkdown` from `src/` into the functions tree; `npm run check:functions-shared` guards drift in pre-commit + CI) |
| `firebase deploy` / `--only functions` / `--only firestore:rules,storage` | Deploy |

Single test: `npx vitest run path/to/file.test.ts` (frontend) or `cd functions && npx jest path/to/file.test.ts` (backend).

Pre-commit hook (`.husky/pre-commit`) runs four gates: `npm run type-check` → `npm run check:agent-docs` → `npm run check:functions-shared` → lint-staged (ESLint --fix + `vitest related --run` on staged JS/TS). Full build is NOT in the hook — `.husky/pre-push` runs type-check + build + `npm run audit`, and `.husky/commit-msg` runs commitlint. Deploys go through GitHub Actions: **pushing to master IS a production deploy** (`deploy.yml`; `.md`-only commits excluded) — watch it with `gh run list` / `gh run watch`, don't ask the user to relay errors.

### 클라우드 세션 (Claude Code on the web)

원격 컨테이너에서 돌고 있다면 (`$CLAUDE_CODE_REMOTE == "true"`) 로컬과 다음이 다르다:

- **의존성**: 매 세션 클론이 새로 만들어져 `node_modules`가 없다. SessionStart 훅(`.claude/hooks/session-start.sh`)이 루트+`functions/`에 `npm ci`를 돌리고 `TZ=Asia/Seoul`(CI와 동일, 컨테이너 기본값은 UTC)을 세팅한다. `fnm`은 불필요 — 컨테이너에 깔린 Node(이 문서를 쓸 때는 22)를 그대로 쓴다. 배포·CI 기준은 Node 24다.
- **`gh` CLI가 없다**: Actions 감시는 GitHub MCP로 — `mcp__github__actions_list` → `mcp__github__actions_get` → `mcp__github__get_job_logs`(`failed_only: true`).
- **`.env`가 없다**: `.gitignore` 대상이라 클론에 없다. lint/type-check/build/test는 그래도 전부 통과하지만, **그 빌드로 배포하면 안 된다** — 자세한 금지선은 `.agent/rules/deploy-guard.md` §5. 요약: 클라우드에서 `firebase deploy` 금지. (`public/firebase-messaging-sw.js`는 2026-09부터 `.gitignore` 대상이라 더 이상 커밋 사고가 나지 않는다.)
- **화면 확인**: 컨테이너의 `localhost:5173`은 사용자 브라우저에서 열 수 없다. Playwright 스크린샷으로 확인한다 (`.claude/skills/run-app/SKILL.md`).
- **컨테이너는 휘발성**: 커밋·푸시하지 않은 작업은 세션 종료와 함께 사라진다.

## Architecture

### Three roles, one codebase
RBAC is the central design constraint (`.agent/rules/role-based-access.md`):
- `superAdmin` — platform owner; org approval/management
- `admin` — org manager; org's beneficiaries, staff, plans, records, settings
- `employee` (활동지원사) — screens center on their assigned class, but **reads are org-wide** (all beneficiaries, plans, records in the org — decided 2026-10-18, `role-based-access.md` §1.1); writes are limited to their own records (14-day window, status `pending_review`/`absent`) plus any delegated menus

UI lives in `src/components/{superAdmin,admin,employee,common,auth}/`. Role gating is enforced **twice**: conditionally in React via `useAuth`, AND again in `firestore.rules` + every Cloud Function. Never rely on hidden UI for security.

### Multi-tenant data isolation
Every org-scoped Firestore doc carries an org-isolation field — but the **field name differs by collection**: `orgId` for most collections (`activityRecords`, `activityPlans`, `beneficiaries`, `programs`, `groups`, `voucherPayments`, …) and `organizationId` for a few (`organizations`, `users`, `classMatchings`). Check `.agent/rules/coding-conventions.md` §3.3 for the mapping before writing a query. All CRUD helpers in `src/lib/firestore/*.ts` take the org ID as their first parameter (named `orgId`). `firestore.rules` enforces this via Custom Claims(`request.auth.token.orgId/role`) 기반 helpers — `isOrgMember(orgId)` / `isOrgAdmin(orgId)` / `isSuperAdmin()` / `canWriteMenu(orgId, menuKey)`; `orgFieldUnchanged()` keeps the org-isolation field immutable on update (see `.agent/rules/firestore-rules.md`). There is **no** superAdmin wildcard rule — include `isSuperAdmin()` explicitly where intended. When adding a collection: write the rule with these helpers, **never** put subcollection rules at the top level — nest them inside the parent `match` block and use the parent wildcard as the orgId.

### Data flow
- React components consume **custom hooks** in `src/hooks/` (domain folders for complex features: `activityRecord/`, `auth/`, `firestore/`, `monthlyActivityReport/`, `programManager/`, `serviceDashboard/`).
- Hooks call **domain CRUD functions** in `src/lib/firestore/{domain}.ts` (re-exported from `src/lib/firestore/index.ts`). Components should not call Firestore directly except for a one-shot `getDoc`.
- Real-time subscriptions use `onSnapshot`; the `useEffect` must return its `unsubscribe`.
- Denormalize across docs (e.g. names alongside IDs) to avoid client-side joins; keep denormalized fields in sync on update.

### Validation & error resilience (AI_RULES.md — strict)
- **Never** bind Firestore/API data with `as` casts or bare `schema.parse()`. Use `schema.safeParse()` or `.catch()` fallbacks on the Zod schema so render never crashes on malformed data. Schemas live in `src/schemas/`.
- **Never** auto-redirect or `signOut()` on `permission-denied` / 401 / 403. First try `auth.currentUser.getIdToken(true)` to refresh; otherwise surface a toast with an explicit user action. See `.agent/skills/handle-firebase-auth-stability/SKILL.md`.

### State management
- **Zustand v5** (`^5.0.12`) for global UI state only (theme, sidebar, toast, modal). Domain data stays in hooks + Firestore.
- Always use individual selectors or `useShallow` — never destructure the entire store (`const { a, b } = useStore()` is banned).
- `persist` middleware requires `version` + `migrate` for offline cache stores.
- Full guide: `.agent/rules/state-management.md`, optimization: `.agent/skills/zustand-store-optimization/SKILL.md`.

### UI conventions
- **Toasts**: In React components, use `useToast()` hook. Outside the React tree (`src/lib/` utilities), import `toast` from `src/lib/toast` (`toast.success('msg')`) — it feeds the same `useToastStore`. `react-hot-toast` was removed (no `<Toaster />` was ever mounted, so its toasts never showed) and is ESLint-banned.
- **Confirms**: `useConfirm()` hook → `await confirm({ message, title, confirmColor })`. `window.alert/confirm/prompt` are ESLint-banned.
- TailwindCSS **v4** (`@tailwindcss/vite`; CSS-first config — `@import "tailwindcss"` + `@theme` in `src/index.css`, no tailwind.config file). v4 emits `oklch()` palette colors. Print/PDF output is **native browser print** (`window.print()`) via `PrintViewShell.tsx` (A4 `@page` + print-only CSS), not DOM capture — the old html2canvas/html2pdf.js PDF-download path was removed 2026-06 (do not reintroduce; see `.agent/skills/add-print-view/SKILL.md`). Dark mode is system+user toggle (`useTheme`, `useForceLightMode` for landing/auth).
- PWA: two service workers — the app SW is built by `vite-plugin-pwa` (injectManifest, `src/sw.ts`); the FCM SW (`public/firebase-messaging-sw.js`) is generated at prebuild by `scripts/generate-sw-config.ts` (never edit the generated file).
- **Accessibility**: All interactive elements need `aria-label`/`role` attributes. This is a disability service app — accessibility is non-negotiable.

### Cloud Functions (`functions/src/`)
TypeScript ESM, `firebase-functions` v7 (2nd gen). Layout: `api/` (callable/HTTP), `triggers/` (Firestore triggers), `scheduler/` (scheduled), `utils/` (shared helpers, e.g. `sendNotification.ts`, `notifyNewApplication.ts`), `caching/`, `scripts/` (one-shot ops). `index.ts` only re-exports — keep business logic in dedicated modules.

Standard config: `region: "asia-northeast3"`, `cors: true` for HTTP, `timeZone: "Asia/Seoul"` + `retryCount: 0` for schedules. Bump `memory`/`timeoutSeconds` only for OCR/AI (512MiB/120s) or backup (1GiB/540s). For triggers that may rewrite their own doc, gate with a `syncSource` flag or before/after field comparison to avoid loops. For race-prone writes (e.g. duplicate reservations, mileage counters), use `db.runTransaction` and re-read inside the transaction.

Alimtalk: Kakao messages go through a Cafe24 PHP proxy → Aligo. Requires `ALIMTALK_PROXY_URL`, `ALIMTALK_PROXY_TOKEN`, `X-API-Token` header; template body must match the registered Aligo template character-for-character (LF newlines).

### Build entry points
`src/main.tsx` is the standard entry. `src/lightEntry.tsx` and `src/appEntry.tsx` exist for split entries (lighter bundle for landing vs full app) — check `vite.config.js` before changing entry behavior.

## Key references
- `.agent/rules/` — authoritative coding conventions (`coding-conventions.md`), Cloud Functions (`cloud-functions.md`), Firestore rules (`firestore-rules.md`), RBAC (`role-based-access.md`), **do-not-reintroduce (`do-not-reintroduce.md` — removed-for-a-reason list)**, deploy guard (`deploy-guard.md`), error handling, offline-first, PWA mobile-first, design system, state management, secure coding, pre-commit, monthly-activity-report.
- `.agent/skills/` — task playbooks. **Consult the relevant SKILL.md before non-trivial changes** in its area. Each one is also registered as a Claude Code skill via an auto-generated wrapper in `.claude/skills/` (regenerate with `npm run check:agent-docs -- --fix` after adding/removing a skill or changing its description):

| Task | Skill path |
|------|------------|
| Add React component | `.agent/skills/add-component/SKILL.md` |
| Add custom hook | `.agent/skills/add-hook/SKILL.md` |
| Add Cloud Function | `.agent/skills/add-cloud-function/SKILL.md` |
| Rate limiting (Cloud Function) | `.agent/skills/add-rate-limiting/SKILL.md` |
| Modify Firestore schema | `.agent/skills/modify-firestore-schema/SKILL.md` |
| Add Firestore subcollection | `.agent/skills/handle-firestore-subcollection/SKILL.md` |
| Zod validation & safe parsing | `.agent/skills/advanced-zod-error-handling/SKILL.md` |
| Auth stability (zombie sessions) | `.agent/skills/handle-firebase-auth-stability/SKILL.md` |
| Excel export | `.agent/skills/add-export-feature/SKILL.md` |
| Print view (A4/PDF) | `.agent/skills/add-print-view/SKILL.md` |
| Dark mode audit | `.agent/skills/dark-mode-audit/SKILL.md` |
| Settings UI pattern | `.agent/skills/settings-ui/SKILL.md` |
| Data migration script | `.agent/skills/data-migration-script/SKILL.md` |
| Firestore query optimization | `.agent/skills/firestore-query-optimization/SKILL.md` |
| Zustand store optimization | `.agent/skills/zustand-store-optimization/SKILL.md` |
| Write tests (Vitest/Playwright) | `.agent/skills/write-test/SKILL.md` |
| Security audit (CSO mode) | `.agent/skills/security-audit/SKILL.md` |
| Kakao alimtalk template | `.agent/skills/add-alimtalk-template/SKILL.md` |
| Sentry & App Check filtering | `.agent/skills/handle-sentry-and-appcheck/SKILL.md` |
| Notifications (in-app + FCM push) | `.agent/skills/add-notification/SKILL.md` |
| Storage file upload | `.agent/skills/add-storage-upload/SKILL.md` |
| Landing/FAQ/release notes content | `.agent/skills/update-service-content/SKILL.md` |
| PWA feature addition | `.agent/skills/add-pwa-feature/SKILL.md` |
| Code cleanup checklist | `.agent/skills/cleanup/SKILL.md` |
| Deployment troubleshooting | `.agent/skills/troubleshoot-deployment/SKILL.md` |

- `AI_RULES.md` — the two non-negotiable safety rules (Zod-safe parsing, safe auth error handling).
- `README.md` — feature list, env var names, Cloud Functions catalogue.
- `OPERATIONS.md`, `ROLLBACK.md` — deploy/incident playbooks.
- `docs/decisions/` — 아키텍처 결정 기록(ADR)과 알려진 부채(코드만으로는 안 보이는 배경·미완 마이그레이션·평행 경로 등).
