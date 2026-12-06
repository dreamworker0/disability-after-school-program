# 출처 및 라이선스

이 `security-audit` 스킬의 **방법론**(확신도 게이트, 익스플로잇 시나리오 의무, 코드 라인 인용 게이트,
변종 분석, 하드 제외 규칙, OWASP/STRIDE 단계 구성)은 다음 오픈소스에서 이식·각색했다.

- **gstack** `/cso` (Chief Security Officer Audit) — https://github.com/garrytan/gstack
- 라이선스: MIT (© Garry Tan)

이식 시 제네릭 grep/규칙은 이 레포의 실제 스택(Firebase Firestore rules·Cloud Functions·Custom Claims
RBAC·멀티테넌트 격리·TossPayments·Kakao 알림톡 프록시·Gemini/OCR)에 맞춰 전면 재작성했다.
gstack 의 바이너리·Bun 런타임·Codex 연동·`~/.gstack/` 산출물 의존성은 포함하지 않는다(순수 플레이북).
