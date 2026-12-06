---
name: setup-github-secrets
description: GitHub Actions 배포 시 발생하는 시크릿 누락 에러(firebaseServiceAccount, ENV_FILE 등)를 해결하고 CI/CD 환경을 설정하는 가이드
---

# GitHub Actions 배포 시크릿 설정 가이드

이 스킬은 GitHub Actions 배포 파이프라인에서 발생하는 `Input required and not supplied: firebaseServiceAccount` 또는 `ENV_FILE` 누락 에러를 해결하기 위한 가이드입니다.

## 📋 문제 원인
GitHub Actions 서버는 로컬 컴퓨터의 `.env` 파일이나 Firebase 로그인 정보를 알 수 없습니다. 따라서 배포 파이프라인이 정상 작동하려면 **GitHub Repository Secrets**에 해당 정보들을 등록해 주어야 합니다.

## 🛠️ 해결 방법 (시크릿 등록)

### 1. GitHub Repository 설정 이동
1. GitHub 웹사이트에서 현재 프로젝트 저장소(Repository)로 이동합니다.
2. 상단 탭에서 **Settings (설정)** 를 클릭합니다.
3. 좌측 메뉴에서 **Secrets and variables** > **Actions** 를 클릭합니다.
4. **New repository secret** 버튼을 눌러 아래 두 가지 시크릿을 추가합니다.

### 2. FIREBASE_SERVICE_ACCOUNT 등록
* **Name:** `FIREBASE_SERVICE_ACCOUNT`
* **Secret:** Firebase 콘솔에서 발급받은 서비스 계정 키(JSON 파일)의 전체 내용을 복사하여 붙여넣습니다.
  * *발급 방법:* Firebase Console > 프로젝트 설정 > 서비스 계정 > 새 비공개 키 생성

### 3. ENV_FILE 등록
* **Name:** `ENV_FILE`
* **Secret:** 로컬 프로젝트 최상단에 있는 `.env` 파일의 전체 내용을 복사하여 붙여넣습니다.
  * (주의: VITE_FIREBASE_API_KEY, TOSS_SECRET_KEY, EMAILJS_PRIVATE_KEY 등이 모두 포함되어 있어야 합니다.)

## 🚀 검증 및 재배포
시크릿 등록이 완료되었다면 다음 방법으로 배포를 재시도합니다.
1. GitHub 웹사이트 상단의 **Actions** 탭으로 이동합니다.
2. 실패했던 최신 워크플로우(예: `Deploy to Firebase Hosting`)를 클릭합니다.
3. 우측 상단의 **Re-run jobs** > **Re-run all jobs**를 클릭하여 파이프라인을 다시 실행합니다.
4. 초록색 체크 표시(✅)와 함께 배포가 성공하는지 확인합니다.
