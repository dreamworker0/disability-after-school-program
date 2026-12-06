#!/bin/bash
# Claude Code on the web(원격 세션) 부팅 스크립트.
#
# 원격 컨테이너는 매 세션 리포를 새로 클론하므로 node_modules 가 없다.
# 이 훅이 없으면 세션마다 lint/type-check/test 첫 실행이 "모듈 없음"으로 깨진다.
# 로컬(윈도우/맥) 세션에서는 개발자가 이미 설치해 둔 상태이므로 아무것도 하지 않는다.
#
# 원칙:
#  - 멱등: node_modules 가 이미 있으면 즉시 통과 (resume/clear/compact 재실행 대비)
#  - npm ci 사용: npm install 은 package-lock.json 을 수정해 추적 파일을 더럽힐 수 있다
#  - functions/prebuild(faqData/legalVersions 복사)는 돌리지 않는다 —
#    추적 중인 사본을 덮어써서 git status 를 더럽히기 때문. 필요할 때만 수동 실행.
set -euo pipefail

# 로컬 세션에서는 건너뛴다
if [ "${CLAUDE_CODE_REMOTE:-}" != "true" ]; then
  exit 0
fi

cd "${CLAUDE_PROJECT_DIR:-$(pwd)}"

# CI(ci.yml)와 동일한 타임존. 컨테이너 기본값은 UTC라서, 이걸 맞추지 않으면
# 날짜 경계에 의존하는 단위테스트가 CI와 다른 결과를 낸다.
if [ -n "${CLAUDE_ENV_FILE:-}" ]; then
  echo 'export TZ="Asia/Seoul"' >> "$CLAUDE_ENV_FILE"
fi

if [ -d node_modules ]; then
  echo "✅ 루트 의존성 이미 설치됨 — 건너뜀"
else
  echo "📦 루트 의존성 설치 (npm ci)..."
  npm ci --no-audit --no-fund
fi

if [ -d functions/node_modules ]; then
  echo "✅ functions 의존성 이미 설치됨 — 건너뜀"
else
  echo "📦 functions 의존성 설치 (npm ci)..."
  (cd functions && npm ci --no-audit --no-fund)
fi

echo "✅ 세션 준비 완료 — npm run lint / type-check / test 실행 가능"
