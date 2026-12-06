---
name: ops
description: Cloud Functions 운영 점검 — 헬스 체크 + 최근 로그 확인을 한번에 실행
---

# 운영 점검 (Operations Check)

Cloud Functions 헬스 체크와 최근 로그를 한번에 확인합니다.

## 1. Cloud Functions 헬스 체크

// turbo
```
fnm env --use-on-cd --shell powershell | Out-String | Invoke-Expression; fnm use 22; npm run health
```
Working directory: `.`

## 2. Cloud Functions 최근 로그 (50줄)

// turbo
```
firebase functions:log --limit 50
```
Working directory: `.`

## 3. Functions 배포 상태 확인

// turbo
```
firebase functions:list
```
Working directory: `.`
