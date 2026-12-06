---
description: Firebase 로컬 에뮬레이터에 개발/테스트용 더미 데이터를 주입 (scripts/seed-db.ts)
---

# 로컬 DB 시드 주입 (DB Seed)

로컬 에뮬레이터에 조직·관리자/직원 계정·이용자 등 더미 데이터를 주입한다.
스크립트는 이미 존재한다: `scripts/seed-db.ts` (`npm run db-seed`).

> ✅ **안전장치**: 스크립트가 `FIRESTORE_EMULATOR_HOST=127.0.0.1:8080`, `FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099`,
> projectId `demo-project`를 하드코딩하므로 프로덕션에 닿지 않는다.

## 1. 전제 조건 — 에뮬레이터 실행 중

```bash
npx firebase emulators:start --only auth,firestore --project demo-project
```

## 2. 시드 주입

// turbo
```bash
npm run db-seed
```

## 참고

- 시드 계정: `admin@test.com` / `employee@test.com` 등 (비밀번호 `password`) — 상세는 `scripts/seed-db.ts`.
- **E2E 에뮬레이터 테스트의 시드는 별개다** — `e2e/emulator/seed.ts`가 `npm run test:e2e:emulator` 실행 시 자동 주입된다.
