# ADR-0001: 배포 파이프라인 가드 — .env 검증 + Secret Manager 키 분리

- **상태**: Accepted
- **날짜**: 2026-06-10 (장애 사후 대응)

## 맥락

2026-06-10 배포에서 두 가지가 동시에 드러났다:

1. **빈/훼손된 `ENV_FILE` 시크릿이 그대로 라이브에 배포** → 프런트 번들이 Firebase 설정 없이 빌드돼
   `auth/invalid-api-key` 로 전체 로그인 불가.
2. **Secret Manager로 관리하는 키(`TOSS_SECRET_KEY`, `GEMINI_API_KEY` 등)가 `functions/.env`에 함께 들어가면
   바인딩 충돌**로 함수 배포가 HTTP 400 으로 실패 (TOSS/GEMINI 전환 시 확인).

## 결정

배포 워크플로([.github/workflows/deploy.yml](../../.github/workflows/deploy.yml))에 두 가드를 상시 적용한다:

1. **`.env` 핵심 키 검증 스텝** — `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_PROJECT_ID`,
   `VITE_FIREBASE_APP_ID`, `ALIMTALK_PROXY_URL` 가 비어 있으면 **빌드 전에 즉시 `exit 1`**.
2. **백엔드 `.env` 생성 시 Secret Manager 키 제외** — `ENV_FILE` 내용과 무관하게
   `TOSS_SECRET_KEY|GEMINI_API_KEY|GMAIL_APP_PASSWORD|ALIMTALK_PROXY_TOKEN` 를 항상 `grep -v` 로 걸러
   `functions/.env` 를 만든다.

## 현재 상태

적용 완료. [deploy.yml](../../.github/workflows/deploy.yml)의 `Validate .env`, `Create .env files` 스텝이 이 결정을 구현한다.

## 남은 작업 / 주의

- 검증 키 목록은 신규 필수 env가 생기면 함께 갱신할 것.
- `FirebaseExtended/action-hosting-deploy@v0` 가 Node 24 대응 릴리스를 내면 핀 버전을 올릴 것
  (deploy.yml의 `Deploy Hosting` 스텝 주석 참고).
