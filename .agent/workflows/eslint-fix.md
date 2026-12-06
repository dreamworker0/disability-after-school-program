---
description: ESLint v9 Flat Config 자동 린트 교정 워크플로우. 프리커밋 훅(pre-commit hook)이나 자동 교정 루프에서 린트 실패가 발생할 때 실행한다.
---

# 🧹 ESLint Flat Config 자동 교정 워크플로우

이 워크플로우는 **ESLint v9 Flat Config** (`eslint.config.js`)와 `typescript-eslint`가 활성화된 본 프로젝트에서, 코드 작성 중이나 Git Commit 전 `lint-staged` 단계에서 발생하는 린트(Lint) 오류를 쉽고 신속하게 자동 복구하는 절차를 정의한다.

---

## 1. 린트 상태 확인 및 자동 진단

에러가 의심되거나 빌드/커밋 전 상태를 체크하려면 다음 명령어를 실행한다.

```bash
# 전체 프로젝트 린트 검사
npm run lint
```

---

## 2. 자동 교정 (eslint --fix) 파이프라인

대다수의 코드 포맷팅, 단순 따옴표/세미콜론 불일치, 객체 축약 표기법, 그리고 import 정렬 오류 등은 ESLint가 자동으로 안전하게 수정할 수 있다.

```bash
# ESLint를 통한 자동 스타일/코드 교정 실행
npx eslint . --fix
```

### 2.1 특정 파일/폴더만 타겟팅하여 수정할 때
```bash
# 특정 디렉터리 내의 파일만 안전하게 자동 수정
npx eslint src/components/admin/ --fix
```

---

## 3. 자주 발생하는 ESLint Flat Config 오류 대처법

Flat Config(`eslint.config.js`) 및 ESLint 9에서는 이전 버전과 다르게 무시된 파일에 경고를 날려 커밋을 차단하는 경우가 있다.

### 3.1 `ignored files` 관련 프리커밋 경고 대처
`lint-staged`나 Git commit 도중 "File ignored because of a matching ignore pattern" 이라는 오류가 발생하는 경우, 아래와 같이 무시 경고를 제외하고 린트를 돌리는 명령어를 사용한다.

```bash
# 무시된 파일에 대한 warning을 무시하고 실행
npx eslint --fix --no-warn-ignored "파일명"
```
*(참고: 이 설정은 이미 본 프로젝트의 `package.json` > `lint-staged` 필드에 `--no-warn-ignored` 옵션으로 반영되어 있습니다.)*

### 3.2 수동 개입이 필요한 에러 패턴 (Auto-fix 불가능 항목)

아래 항목들은 자동 수정(`--fix`)이 불가능하므로, 에이전트와 개발자가 직접 수정해야 한다.

| 에러 유형 | 원인 | 해결책 |
|-----------|------|--------|
| `@typescript-eslint/no-explicit-any` | `any` 타입 사용 금지 | 구체적인 인터페이스/타입 정의를 부여하거나 `unknown` 지정 후 타입 가드 사용 |
| `@typescript-eslint/no-unused-vars` | 선언 후 미사용된 변수 존재 | 사용하지 않는 변수를 완전히 삭제하거나, 필수 파라미터인 경우 이름 앞에 언더바(`_`) 접두사 적용 (예: `_param`) |
| `react-hooks/exhaustive-deps` | `useEffect` 의존성 배열 누락 | 필요한 의존성을 포함하거나, 리렌더링 방지가 목적이라면 `useCallback`/`useMemo`를 설계하여 의존성 배열에 주입 |
| `react-refresh/only-export-components` | 컴포넌트 파일 내에 일반 객체/함수를 함께 named export 함 | 컴포넌트 이외의 순수 헬퍼 함수나 상수는 `lib/` 또는 별도 헬퍼 파일로 분리하여 import 처리 |

---

## 4. 에이전트 실행 지침

1. 에이전트가 코드를 다 짠 뒤 실행하는 **자동 교정 루프(Auto-Correction Loop)**에서 린트 실패가 발생한 경우, 무작정 소스코드를 재설계하기 전에 먼저 `npx eslint "수정된파일경로" --fix`를 실행하여 1차 보정을 진행하세요.
2. 수동 수정이 요구되는 `any` 타입 및 미사용 변수 문제는 에이전트가 코드를 직접 빌드(tsc) 검증하며 깨끗하게 정비한 뒤 최종 코드를 제출해야 합니다.
