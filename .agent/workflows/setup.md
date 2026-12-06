---
description: 프로젝트 초기 설정(의존성 설치, Husky 훅 설치, 로컬 환경변수 확인)을 수행하는 온보딩 자동화 스크립트
---

# 프로젝트 환경 설정 스크립트 (Setup / Onboard)

처음 저장소를 클론받았거나 로컬 환경 최신화가 필요할 때 실행한다.

## 0. Node 22 확인 (필수 — Node 24는 빌드 실패)

// turbo
```bash
fnm env --use-on-cd --shell powershell | Out-String | Invoke-Expression; fnm use 22; node --version
```

## 1. 패키지 의존성 설치 (+ `prepare`가 Husky 훅 자동 설치)

// turbo
```bash
npm install
```

## 2. 로컬 환경변수 확인

`.env.local`(또는 `.env`)에 `VITE_FIREBASE_*` 키가 필요하다. **`.env.example` 템플릿은 없다** —
키 목록은 `README.md`의 환경변수 섹션을 참고하고, 실제 값은 기존 개발 환경이나
GitHub Secrets(`ENV_FILE`) 관리자에게 받는다 (`docs/decisions/0001-deploy-env-and-secret-hardening.md` 참고).

```powershell
if (Test-Path ".env.local") { Write-Host "✅ .env.local 존재" } elseif (Test-Path ".env") { Write-Host "✅ .env 존재" } else { Write-Host "⚠️ 환경변수 파일 없음 — README 참고하여 생성 필요" }
```

## 3. 설치 검증

// turbo
```bash
npm run lint
```
// turbo
```bash
npm run type-check
```

---
> **완료 메세지**
> 모든 설정이 완료되었습니다! `npm run dev`를 실행하여 개발 서버를 시작해 주세요.
