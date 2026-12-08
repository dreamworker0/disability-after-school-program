---
description: 프로덕션 빌드 검증 (배포 없이 빌드만 실행)
---

// turbo-all

> ⚠️ **Node 24 LTS를 사용합니다** (CI·배포·Functions 런타임과 같은 버전). 예전의 "Node 24에서 Rollup 스택 오버플로우" 문제는 2026-12 기준 재현되지 않습니다.

1. Activate fnm + Switch to Node 24 LTS:
```
fnm env --use-on-cd --shell powershell | Out-String | Invoke-Expression; fnm use 24
```
Working directory: `.`

2. Verify Node version (반드시 v24.x 확인):
```
node --version
```
Working directory: `.`

3. Build for production:
```
npm run build
```
Working directory: `.`
