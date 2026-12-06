/**
 * 배정시간 관련 상수.
 *
 * ⚠️ 이 파일은 **의존성이 없어야 한다.** 앱(Vite)뿐 아니라 Node 로 도는 `scripts/*.ts` 에서도
 * 임포트하기 때문이다. `src/schemas/*` 는 `src/lib/sentry.ts` 를 거쳐 `import.meta.env` 에
 * 닿으므로 Node 에서 로드하면 즉시 죽는다 — 그래서 상수를 여기로 분리했다.
 */

/**
 * 방과후활동서비스 월 배정시간의 제도 기본값(시간/월).
 * 기관 설정(`organization.defaultAllottedHours`)으로 덮어쓸 수 있으며, 설정이 없을 때의 폴백이다.
 * 활동지원(132/176시간) 서식을 물려받은 흔적이 남아 있었으나 방과후는 66시간 단일 기준이다(ADR-0007).
 */
export const DEFAULT_ALLOTTED_HOURS = 66;
