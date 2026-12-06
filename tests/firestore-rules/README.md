# Firestore Rules Tests

`firestore.rules`·`storage.rules` 의 멀티테넌시·RBAC 회귀를 막기 위한 시뮬레이터 기반 통합 테스트.

## 실행

```bash
# 1. Firestore·Storage 에뮬레이터를 띄운 채 한 번에:
npm run test:rules:ci

# 2. 별도 터미널에서 에뮬레이터를 띄우고 빠르게 반복:
firebase emulators:start --only firestore,storage
npm run test:rules
```

## 시나리오 분류

- `beneficiaries.test.ts` — cross-org isolation, role 별 read/write 매트릭스
- `activityRecords.test.ts` — 소유자 기반 update, admin override, 권한 매트릭스
- `users.test.ts` — role/organizationId 자기변경 차단, soft-leave 허용, superAdmin 권한
- `organizations.test.ts` — 클라이언트 기관 생성 차단, admin 수정 금지 필드
- `storage.test.ts` — `storage.rules` (기관 증빙 경로 서버 전용 쓰기, 피드백 첨부 본인 폴더)

## 새 컬렉션을 추가했을 때 (체크리스트)

1. `firestore.rules` 에 `match` 블록 추가 (helper 활용: `belongsToMyOrg / isOrgAdmin / canWriteMenu`).
2. 본 디렉터리에 `{collection}.test.ts` 신설:
   - cross-org 차단 케이스 ≥ 1
   - role 매트릭스 (superAdmin/admin/employee with-perm/employee without-perm/anon) ≥ 1 each
   - 필드 immutability (role/orgId 등 보호 필드) ≥ 1
3. `npm run test:rules:ci` 통과 확인.

## 주의

- `setup.ts` 의 `authed(env, uid, { role, orgId })` 는 Custom Claims 를 시뮬레이션함. 실제 배포는 `functions/src/api/setCustomClaims` 가 동일 키로 클레임을 박는다 — 이 둘이 동기화되어야 한다.
- `withSecurityRulesDisabled` 는 시드(setup) 용도로만 사용. 검증 단계는 반드시 정상 컨텍스트로.
