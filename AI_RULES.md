# AI 에이전트 프로젝트 강제 준수 룰 (AI_RULES)

이 프로젝트에서 코드를 생성하거나 수정하는 AI 에이전트는 아래의 규칙을 **반드시 준수**해야 합니다.

## Rule 1: 안전한 데이터 패칭 (Robust Data Fetching Rule)

Firebase Firestore나 외부 API로부터 데이터를 패칭하여 화면에 그릴 때, 데이터의 누락이나 예기치 않은 구조(예: unstringifiable data)로 인한 React 렌더링 크래시를 방지해야 합니다.

- **절대 금지**: 데이터 응답을 타입 단언(`as`)만으로 바인딩하거나, Zod의 `schema.parse()`를 에러 처리 없이 사용하는 행위.
- **필수 지침**: 
  - 응답 데이터는 반드시 Zod 스키마를 통해 검증해야 합니다.
  - 파싱 실패 시 전체 앱이 죽지 않도록 `schema.safeParse()`를 쓰거나, 스키마 자체에 `.catch()` 폴백(Fallback)을 달아 항상 렌더링 가능한 기본값을 반환하도록 작성하세요.
  - (참조 스킬: `advanced-zod-error-handling`)

## Rule 2: 안전한 인증 에러 핸들링 (Safe Auth Error Handling Rule)

Firebase 인증 관련 "좀비 세션" 및 무한 리다이렉트 루프 버그를 방지하기 위한 강제 룰입니다.

- **절대 금지**: 권한 거부 에러(401, 403, `permission-denied`)를 Catch한 블록 안에서, 명시적인 사용자 동의나 타임아웃 없이 `window.location.href = '/login'` 등 리다이렉트 로직을 직접 실행하거나 강제 로그아웃(`signOut()`) 시키는 행위.
- **필수 지침**: 
  - 에러가 발생하면 Toast나 Alert UI로 권한 만료 상태를 렌더링하고, 사용자에게 명시적으로 "새로고침"이나 "로그아웃" 버튼을 누르도록 유도하세요.
  - 가능한 경우 먼저 `auth.currentUser.getIdToken(true)`를 시도하여 토큰 강제 갱신으로 세션을 살려내도록 코드를 작성하세요.
  - (참조 스킬: `handle-firebase-auth-stability`)

## 적용 범위
이 룰들은 프론트엔드 React 컴포넌트, 커스텀 훅(`src/hooks/`), 데이터 패칭 유틸(`src/lib/`)의 신규 작성 및 수정 시 모든 파일에 적용됩니다.
