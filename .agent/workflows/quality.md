---
name: quality
description: 코드 품질 종합 점검 — 보안 감사 + ESLint + 미사용 패키지 탐지 + 빌드 검증
---

# 품질 종합 점검 (Quality Check)

보안 감사, 린트, 미사용 패키지, 빌드를 한번에 점검합니다.

## 1. 보안 감사 (npm audit + 커스텀 체크)

// turbo
```
fnm env --use-on-cd --shell powershell | Out-String | Invoke-Expression; fnm use 22; npm run audit
```
Working directory: `.`

## 2. ESLint 린트 검사

// turbo
```
npm run lint
```
Working directory: `.`

## 3. 미사용 패키지 탐지 (depcheck)

// turbo
```
npx -y depcheck --ignores="@types/*,autoprefixer,postcss,tailwindcss,@eslint/*,globals,eslint-plugin-*"
```
Working directory: `.`

## 4. 프로덕션 빌드 검증

// turbo
```
npm run build
```
Working directory: `.`

## 5. 타입 체크

// turbo
```
npm run type-check
```
Working directory: `.`
