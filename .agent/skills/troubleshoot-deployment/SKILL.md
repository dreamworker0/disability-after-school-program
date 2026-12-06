---
name: troubleshoot-deployment
description: Firebase 배포(Hosting, Functions, Rules) 실패 시 진단 및 해결 플로우차트
---

# 🔧 배포 트러블슈팅 가이드

Firebase 배포(Hosting, Functions, Firestore Rules)가 실패했을 때의 진단 플로우차트.

---

## 0. 이 저장소의 배포 모델 — 먼저 이해할 것

**master 푸시 = 프로덕션 배포**다. `.github/workflows/deploy.yml`이 Hosting + Functions + Rules + Indexes를 전체 배포한다 (문서/워크플로만 바뀐 커밋은 `paths-ignore: '.github/**', '**.md'`로 제외 — 필요 시 `workflow_dispatch` 수동 실행). 수동 `firebase deploy`는 예외 경로다. 상세 절차: [deploy 워크플로우](../../workflows/deploy.md), 배포 전 검증 규칙: [deploy-guard](../../rules/deploy-guard.md).

배포 실패는 **에이전트가 gh CLI로 직접 진단**한다 — 사용자에게 에러를 복사해 달라고 요청하지 않는다:

```bash
gh run list --limit 5                # 최근 실행 상태
gh run watch <run-id>                # 진행 중 실행 감시
gh run view <run-id> --log-failed    # 실패 스텝 로그만 출력
```

### 알려진 반복 이슈 (이미 해결된 것 — 재발 시 참고)

| 증상 | 원인/처리 |
|------|-----------|
| Hosting 배포가 400 `"...is the current active version"`으로 exit 1 | firebase-tools의 알려진 무해 오류(콘텐츠 무변경·릴리스 재시도 레이스). 릴리스는 이미 라이브 반영됨. deploy.yml의 Deploy Hosting 스텝이 이 메시지만 성공 처리한다(2026-06-26, 커밋 `60f5e25`·`70d6032`에서 CLI 전환+처리). 그 외 400은 진짜 실패로 취급. |
| PR 프리뷰 채널 409 `"already exists"` / 'Deploy Preview' 체크런 빨강 | raw CLI `hosting:channel:deploy`의 버그(존재하지 않는 채널에도 409). `preview.yml`은 FirebaseExtended action-hosting-deploy + `continue-on-error` + `repoToken` 생략으로 해결됨(커밋 `73b8ec6`→`9fae896`→`583c557`→`e6b740b`). 프리뷰 URL은 스텝 로그에서 확인. |
| Functions 배포 400 `"Secret environment variable overlaps non secret environment variable"` | Secret Manager 키(TOSS_SECRET_KEY·GEMINI_API_KEY·GMAIL_APP_PASSWORD·ALIMTALK_PROXY_TOKEN)가 `functions/.env`에 중복 존재. deploy.yml이 항상 걸러내지만, **새 시크릿 추가 시 deploy.yml의 grep 필터 목록에도 추가**해야 한다. |
| 빌드는 성공했는데 라이브가 `auth/invalid-api-key` | `ENV_FILE` 시크릿 훼손(2026-06-10 장애). deploy.yml의 "Validate .env" 스텝이 사전 차단 — 이 스텝에서 실패하면 GitHub Secrets의 ENV_FILE부터 확인. |

---

## 1. Hosting 배포 실패

```
빌드 실패?
├── 예 → npm run build 에러 확인
│   ├── TypeScript 에러 → npm run type-check로 에러 위치 특정 → 수정
│   ├── import 에러 → 파일 경로/이름 확인, 삭제된 파일 참조 확인
│   ├── Vite 플러그인 에러 → vite.config.js 확인
│   └── Out of Memory → NODE_OPTIONS=--max-old-space-size=4096
│
└── 아니오 → firebase deploy --only hosting 에러 확인
    ├── "not authorized" → firebase login --reauth
    ├── "quota exceeded" → Firebase 콘솔에서 할당량 확인
    ├── "file not found" → dist/ 디렉토리 존재 여부 확인
    └── 400 "is the current active version" → 무해 (위 §0 표 참고)
```

## 2. Functions 배포 실패

```
빌드 실패? (cd functions && npm run build)
├── 예 → TypeScript 컴파일 에러
│   ├── 타입 에러 → functions/src/ 내 타입 수정
│   ├── import 에러 → ESM import 경로에 .js 확장자 확인
│   └── 의존성 에러 → cd functions && npm install
│
└── 아니오 → firebase deploy --only functions 에러 확인
    ├── "Failed to load function definition"
    │   └── index.ts에서 export 확인 (모든 함수 등록되어 있는가?)
    ├── "Secret environment variable overlaps..."
    │   └── functions/.env에서 Secret Manager 키 제거 (위 §0 표 참고)
    ├── 시크릿 미등록으로 실패
    │   └── firebase functions:secrets:set <NAME> 후 재배포
    ├── "Detailed stack trace: Error: memory..."
    │   └── 메모리/타임아웃 설정 확인 (globalOptions 또는 개별 함수)
    ├── "Could not resolve source"
    │   └── functions/package.json의 main 필드 확인 → "main": "lib/index.js"
    ├── "Quota exceeded"
    │   └── Cloud Functions 할당량 확인, 불필요한 함수 정리
    └── "Precondition check failed"
        └── Node.js 버전 확인: fnm use 22 && node --version
```

## 3. Firestore Rules 배포 실패

```
firebase deploy --only firestore:rules 실패?
├── "Line X: ..." → 해당 줄 문법 에러 수정
│   ├── 세미콜론 누락
│   ├── 함수명 오타
│   └── match 경로 오류 (와일드카드 중첩 확인)
│
├── "rules file ... not found"
│   └── firebase.json의 firestore.rules 경로 확인
│
└── 인덱스 배포 실패
    └── firestore.indexes.json 문법 확인
        ├── 필드명 오타
        └── 중복 인덱스 제거
```

## 4. CI/CD (GitHub Actions) 실패

```
GitHub Actions 워크플로 실패? (gh run view <id> --log-failed 로 스텝 특정)
├── "secret not found" → GitHub Secrets 설정 확인
│   └── FIREBASE_SERVICE_ACCOUNT, ENV_FILE 등
│
├── "Validate .env" 스텝 실패 → ENV_FILE 시크릿 훼손/누락 (위 §0 표 참고)
│
├── "npm ci failed" → package-lock.json 불일치
│   └── 로컬에서 npm install 후 lock 파일 커밋
│
├── "Node version mismatch" → .node-version 또는 워크플로 파일 확인
│
├── Unit tests / Security audit 스텝 실패
│   └── 로컬에서 npx vitest run / npm run audit 재현 후 수정
│
└── "firebase deploy failed in CI"
    ├── SA(서비스 계정) 권한 확인
    ├── Hosting 400 / Preview 409 → 위 §0 표의 알려진 이슈인지 먼저 대조
    └── .env 시크릿 값이 올바른지 확인
```

## 5. 공통 진단 명령어

```bash
# CI 배포 상태 (표준 경로)
gh run list --limit 5
gh run view <run-id> --log-failed

# Node.js 버전 확인
fnm use 22 && node --version

# Firebase CLI 인증 상태
firebase login:list

# 프로젝트 설정 확인
firebase projects:list
firebase use --add

# Functions 로그 확인 (배포 직후 에러)
firebase functions:log --limit 20

# 현재 배포된 규칙 확인
firebase firestore:rules:list
```

## 6. 에이전트 체크리스트

배포 실패 시:
- [ ] 표준 배포(master 푸시)라면 `gh run view --log-failed`로 실패 스텝을 직접 특정한다 — 사용자에게 에러 복사를 요청하지 않는다
- [ ] §0의 알려진 반복 이슈(무해 400·프리뷰 409·시크릿 overlap)인지 먼저 대조한다
- [ ] 에러 메시지를 정확히 읽고 위 플로우차트에서 해당 경로를 따라간다
- [ ] 로컬에서 빌드/린트/타입체크가 통과하는지 먼저 확인한다
- [ ] Node.js 22 환경인지 확인한다 (`fnm use 22`)
- [ ] 최근 변경된 파일이 에러의 원인인지 `git diff`로 확인한다
- [ ] 해결 후 반드시 동일 명령으로 재검증한다 (수정을 master에 올리기 전엔 "수정함 ≠ 배포됨")
