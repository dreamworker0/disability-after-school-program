# 스테이징 환경 가이드

> 프로덕션과 분리된 스테이징 환경을 구성하여 배포 전 검증을 수행하는 절차를 안내합니다.

---

## 1. Firebase 프로젝트 분리

### 1.1 스테이징 프로젝트 생성

1. [Firebase Console](https://console.firebase.google.com/)에서 **새 프로젝트 생성**
2. 프로젝트 이름: `disability-after-school-staging` (권장)
3. 프로덕션과 동일한 서비스를 활성화:
   - Authentication (동일 Sign-in 제공업체)
   - Cloud Firestore
   - Cloud Functions
   - Hosting
   - Cloud Storage

### 1.2 `.firebaserc` 설정

```json
{
  "projects": {
    "default": "disability-after-school",
    "staging": "disability-after-school-staging"
  }
}
```

### 1.3 프로젝트 전환

```bash
# 스테이징 프로젝트로 전환
firebase use staging

# 프로덕션 프로젝트로 복귀
firebase use default
```

---

## 2. 환경변수 관리

### 2.1 파일 구조

| 파일 | 용도 | Git 추적 |
|------|------|----------|
| `.env` | 공통 환경변수 (빌드 시 주입) | ❌ `.gitignore` |
| `.env.local` | 로컬 개발 오버라이드 | ❌ `.gitignore` |
| `.env.staging` | 스테이징 전용 환경변수 | ❌ `.gitignore` |
| `.env.local.example` | 로컬 환경변수 템플릿 | ✅ |

### 2.2 스테이징 환경변수 파일 (`.env.staging`)

```env
# Firebase 스테이징 프로젝트 설정
VITE_FIREBASE_API_KEY=AIzaSy...staging
VITE_FIREBASE_AUTH_DOMAIN=disability-after-school-staging.firebaseapp.com
VITE_FIREBASE_PROJECT_ID=disability-after-school-staging
VITE_FIREBASE_STORAGE_BUCKET=disability-after-school-staging.firebasestorage.app
VITE_FIREBASE_MESSAGING_SENDER_ID=000000000000
VITE_FIREBASE_APP_ID=1:000000000000:web:staging_app_id
VITE_FIREBASE_MEASUREMENT_ID=G-STAGING

# 스테이징 전용 플래그
VITE_ENVIRONMENT=staging
```

### 2.3 빌드 시 환경 분기

```bash
# 프로덕션 빌드
npm run build

# 스테이징 빌드 (Vite 모드 활용)
npx vite build --mode staging
```

`vite.config.js`에서 `--mode staging`으로 실행하면 `.env.staging`이 자동 로드됩니다.

---

## 3. CI/CD 파이프라인 연동

### 3.1 GitHub Secrets 분리

| 시크릿 이름 | 프로덕션 | 스테이징 |
|-------------|----------|----------|
| `ENV_FILE` | 프로덕션 `.env` 내용 | – |
| `ENV_FILE_STAGING` | – | 스테이징 `.env` 내용 |
| `FIREBASE_SERVICE_ACCOUNT` | 프로덕션 SA JSON | – |
| `FIREBASE_SERVICE_ACCOUNT_STAGING` | – | 스테이징 SA JSON |

### 3.2 스테이징 배포 워크플로우 예시

```yaml
name: Deploy — 스테이징

on:
  push:
    branches: [develop]
  workflow_dispatch:

jobs:
  deploy-staging:
    runs-on: ubuntu-latest
    timeout-minutes: 15
    env:
      TZ: "Asia/Seoul"

    steps:
      - uses: actions/checkout@v4

      - name: Setup Node 22
        uses: actions/setup-node@v4
        with:
          node-version: 22
          cache: npm

      - name: Install dependencies
        run: npm ci

      - name: Install functions dependencies
        run: cd functions && npm ci

      - name: Create .env files
        run: |
          echo "${{ secrets.ENV_FILE_STAGING }}" > .env
          echo "${{ secrets.ENV_FILE_STAGING }}" | grep -vE '^(TOSS_SECRET_KEY|GEMINI_API_KEY)=' > functions/.env

      - name: Build
        run: npm run build

      - name: Deploy Hosting (스테이징)
        uses: FirebaseExtended/action-hosting-deploy@v0
        with:
          repoToken: ${{ secrets.GITHUB_TOKEN }}
          firebaseServiceAccount: ${{ secrets.FIREBASE_SERVICE_ACCOUNT_STAGING }}
          channelId: live
          projectId: disability-after-school-staging

      - name: Build & Deploy Functions
        env:
          FIREBASE_SERVICE_ACCOUNT: ${{ secrets.FIREBASE_SERVICE_ACCOUNT_STAGING }}
        run: |
          cd functions && npm run build && cd ..
          export GOOGLE_APPLICATION_CREDENTIALS=$(mktemp)
          echo "$FIREBASE_SERVICE_ACCOUNT" > "$GOOGLE_APPLICATION_CREDENTIALS"
          npx firebase-tools deploy --only functions,firestore:rules --force --project disability-after-school-staging
          rm -f "$GOOGLE_APPLICATION_CREDENTIALS"
```

### 3.3 브랜치 전략

```
master ──────────────────► 프로덕션 배포 (deploy.yml)
  │
  └── develop ───────────► 스테이징 배포 (deploy-staging.yml)
       │
       └── feature/* ────► PR → CI 검증 (ci.yml)
```

---

## 4. Firestore 데이터 격리

- 스테이징과 프로덕션은 **완전히 별도의 Firebase 프로젝트**이므로 데이터가 자연적으로 격리됩니다.
- 테스트 데이터는 `npm run db-seed` 스크립트로 주입할 수 있습니다.
- 프로덕션 데이터를 스테이징으로 복제해야 할 경우:
  ```bash
  # 프로덕션에서 내보내기
  firebase use default
  npm run db-export

  # 스테이징으로 가져오기 (수동 또는 스크립트)
  firebase use staging
  npm run db-seed
  ```

---

## 5. 주의사항

- ⚠️ 스테이징 프로젝트의 **보안 규칙(firestore.rules, storage.rules)**은 프로덕션과 동일하게 유지해야 합니다.
- ⚠️ Secret Manager 키(TOSS_SECRET_KEY, GEMINI_API_KEY 등)는 스테이징 프로젝트에도 별도 등록이 필요합니다.
- ⚠️ 알림톡(Cafe24 프록시) 등 외부 서비스의 스테이징 엔드포인트가 있다면 별도 설정해야 합니다.
- ✅ 스테이징 환경에서 `VITE_ENVIRONMENT=staging` 플래그를 활용하여 UI에 환경 표시 배너를 추가하는 것을 권장합니다.
