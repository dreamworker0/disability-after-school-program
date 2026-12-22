# 🔄 배포 롤백 전략

> 프로덕션 장애 발생 시 안전하게 이전 상태로 되돌리는 절차.

---

## 장애 시 롤백 순서

> **Rules → Functions → Hosting** 순서로 롤백한다.
> 데이터 접근 규칙이 가장 먼저 안전해야 하고, 프론트엔드는 마지막에 복구한다.

```
1. Firestore/Storage Rules 롤백  (데이터 보호 최우선)
2. Cloud Functions 롤백           (서버 로직 복구)
3. Hosting 롤백                   (프론트엔드 복구)
```

---

## 1. Firebase Hosting 롤백

### 방법 A: Firebase Console (가장 빠름)
1. [Firebase Console](https://console.firebase.google.com) → Hosting
2. **릴리즈 기록**에서 이전 버전 옆 `⋮` 클릭
3. **"롤백"** 선택 → 즉시 반영 (캐시 무효화 포함)

### 방법 B: CLI
```bash
firebase hosting:clone disability-after-school@<버전 ID> disability-after-school:live --project disability-after-school
```
되돌릴 릴리즈의 버전 ID를 알아야 한다. 모르면 방법 A를 쓴다. (`hosting:rollback` 이라는 명령은 firebase CLI에 없다)

### 방법 C: 이전 커밋으로 재배포
```bash
git log --oneline -5                    # 이전 정상 커밋 확인
git checkout <commit-hash>              # 해당 커밋으로 이동
npm run build                           # 빌드
firebase deploy --only hosting          # Hosting만 배포
git checkout master                     # 원래 브랜치로 복귀
```

---

## 2. Cloud Functions 롤백

### 방법 A: 이전 커밋에서 재배포 (추천)
```bash
git log --oneline -5                    # 이전 정상 커밋 확인
git checkout <commit-hash>              # 해당 커밋으로 이동
cd functions && npm ci && npm run build # 의존성 설치 + 빌드
cd .. && firebase deploy --only functions --project disability-after-school
git checkout master                     # 원래 브랜치로 복귀
```

### 방법 B: GCP Console에서 트래픽 전환
1. [Cloud Console](https://console.cloud.google.com) → Cloud Functions
2. 해당 함수 선택 → **수정 버전** 탭
3. 이전 버전으로 트래픽 100% 전환

### 특정 함수만 롤백
```bash
# 특정 함수만 재배포
firebase deploy --only functions:ocrDocument,functions:joinOrganization
```

---

## 3. Firestore Rules 롤백

### 방법 A: Firebase Console (가장 빠름)
1. Firebase Console → Firestore → **규칙** 탭
2. **규칙 기록** 클릭 → 이전 버전 선택
3. **되돌리기** 버튼

### 방법 B: Git에서 이전 규칙 복원
```bash
git log --oneline -- firestore.rules    # 이전 정상 버전 확인
git checkout <commit-hash> -- firestore.rules
firebase deploy --only firestore:rules --project disability-after-school
```

### Storage Rules도 동일
```bash
git checkout <commit-hash> -- storage.rules
firebase deploy --only storage --project disability-after-school
```

---

## 4. 롤백한 뒤 — 프로덕션을 다시 master 에 맞추기

위 방법으로 롤백해도 `master`는 그대로이고, 배포 판정(`deploy.yml`의 `gate` 잡)은 롤백한 사실을 모른다.
문제의 커밋이 아직 배포돼 있다고 보고 다음 배포를 판정하므로 아래를 지킨다.

1. **원인부터 master 에서 고친다.** 문제의 커밋을 되돌리거나(revert) 고친 PR을 머지하면 앱 변경이 있으므로 평소처럼 자동 배포된다. 보통은 이것으로 끝이다.
2. **그 전에 다른 앱 변경을 머지하지 않는다.** 배포는 항상 master 전체를 올리므로 문제의 커밋도 다시 나간다.
3. **문서(`.md`, `docs/**`)나 `.github/**`만 바꾼 커밋으로는 다시 배포되지 않는다.** 문서만 바꾸면 CI부터 돌지 않고, `.github/**`만 바꾸면 `gate`가 배포를 생략한다. 프로덕션은 롤백된 상태로 남는다.
4. **앱 코드를 바꿀 필요가 없었다면 수동으로 배포한다** (외부 장애였거나 잘못 롤백한 경우). GitHub → Actions → "Deploy — 프로덕션 배포" → **Run workflow** → `master`, 또는:

```bash
gh workflow run deploy.yml --ref master
```

> 수동 실행은 변경 판정도 CI 결과 확인도 거치지 않고 master 최신 커밋을 배포한다 (단위 테스트와 보안 점검만 다시 돌고, 린트·rules 테스트·E2E는 돌지 않는다). master 의 최근 CI가 성공했는지 먼저 확인한다.

### ⛔ 지난 Deploy 실행을 재실행(Re-run)하지 않는다

재실행은 그 실행이 처음 돌 때의 커밋을 다시 쓴다. 다음 경우에는 `gate`가 막지 못해 옛 버전이 프로덕션에 올라간다.

- `deploy` 잡만 재실행 — GitHub가 `gate`를 다시 돌리지 않고 예전 판정 결과를 그대로 쓴다.
- 수동(Run workflow)으로 돌렸던 실행을 재실행 — 수동 실행은 판정 없이 배포한다.
- 옛 커밋 차단이 들어가기 전(2026-12-22 이전)의 실행을 재실행 — 예전 판정 방식으로 돈다.

가장 최근 배포가 일시 오류로 실패했을 때 그 실행을 재실행하는 것은 괜찮다. 그 밖에는 위 4번처럼 새로 실행한다.
실수로 옛 버전을 올렸을 때도 4번으로 master 를 다시 배포한다.

---

## 5. 배포 전 체크리스트

배포 전에 아래 항목을 확인하여 롤백 필요성을 최소화한다:

- [ ] `npm run build` 성공
- [ ] `npx vitest run` 전체 테스트 통과
- [ ] `cd functions && npm run build && npm test` Functions 빌드+테스트 통과
- [ ] `npx tsc --noEmit` 타입 체크 통과
- [ ] Firestore Rules 변경 시 → `firebase deploy --only firestore:rules` 먼저 단독 배포

> **💡 Tip**: 표준 배포는 master 푸시 → GitHub Actions(`deploy.yml`) 자동 배포다. `/deploy` 워크플로우 참고.

---

## 6. 장애 대응 커뮤니케이션

| 단계 | 행동 |
|------|------|
| **감지** | Sentry 알림 또는 사용자 피드백으로 장애 확인 |
| **판단** | Cloud Functions 로그 확인 (`/logs` 워크플로우) |
| **롤백** | 위 순서에 따라 영향 범위에 맞게 롤백 |
| **확인** | 서비스 정상 동작 확인 (주요 기능 수동 테스트) |
| **원인 분석** | 장애 원인 파악 후 수정 → 재배포 (§4) |
