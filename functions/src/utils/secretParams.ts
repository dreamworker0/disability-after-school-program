/**
 * Secret Manager 파라미터 단일 정의.
 *
 * defineSecret 값은 함수 옵션 `secrets: [...]` 에 선언한 함수에만 동명의
 * 환경변수로 마운트된다. 발송 헬퍼(sendAlimtalk·sendApprovalEmail 등)는
 * process.env 로 읽으므로, **헬퍼를 (간접) 호출하는 모든 함수가 여기 시크릿을
 * 선언해야 한다** — 누락하면 런타임에 "환경변수 미설정"으로 발송이 조용히 실패한다.
 *
 * 배포 전 필수 (미등록 시 deploy --only functions 가 실패):
 *   firebase functions:secrets:set GMAIL_APP_PASSWORD
 *   firebase functions:secrets:set ALIMTALK_PROXY_TOKEN
 *   firebase functions:secrets:set GEMINI_API_KEY
 *   firebase functions:secrets:set ANTHROPIC_API_KEY
 * 등록 후 functions/.env 의 같은 키는 제거할 것 — 남아 있으면 Secret Manager
 * 바인딩과 충돌해 해당 함수 배포가 400으로 실패한다(2026-06-10 TOSS/GEMINI 전환 때 확인).
 *
 * 비밀이 아닌 설정(GMAIL_USER·ALIMTALK_PROXY_URL·NEW_ORG_ALERT_EMAIL)은 .env 유지.
 */
import { defineSecret } from "firebase-functions/params";

export const GMAIL_APP_PASSWORD = defineSecret("GMAIL_APP_PASSWORD");
export const ALIMTALK_PROXY_TOKEN = defineSecret("ALIMTALK_PROXY_TOKEN");
// OCR/AI 용 Gemini 키. ocrDocument·askAI 는 각 모듈에서 로컬 defineSecret 하지만,
// autoApproveOrgApplication 트리거처럼 여러 헬퍼를 함께 쓰는 함수는 여기서 공유 선언한다.
// (동일 시크릿을 여러 번 defineSecret 해도 동일 Secret Manager 자원을 가리켜 안전)
export const GEMINI_API_KEY = defineSecret("GEMINI_API_KEY");
// 생성형 AI 주 공급자(Claude) 키 — utils/aiClient.ts 가 먼저 쓰고, 실패하면 GEMINI_API_KEY 로 대체한다.
// Anthropic Console(console.anthropic.com)에서 발급한 API 키여야 한다(Claude 구독 토큰은 앱에 쓸 수 없다).
//   firebase functions:secrets:set ANTHROPIC_API_KEY
// AI 를 쓰는 함수는 두 키를 모두 secrets 에 선언한다 — 하나만 선언하면 그쪽 값이 빈 문자열이 된다.
export const ANTHROPIC_API_KEY = defineSecret("ANTHROPIC_API_KEY");

/** aiClient.generateAiText 에 넘길 키 묶음 (함수 실행 중에만 호출할 것 — 배포 시점에는 값이 없다) */
export function aiKeys(): { anthropic: string; gemini: string } {
    return { anthropic: ANTHROPIC_API_KEY.value(), gemini: GEMINI_API_KEY.value() };
}
