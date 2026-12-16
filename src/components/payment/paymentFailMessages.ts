/**
 * 결제 실패 화면(PaymentFail.tsx)에 보여 줄 문구 — 주소창 문구 대신 정해 둔 문구만 쓴다.
 */
export const DEFAULT_PAYMENT_FAIL_MESSAGE = '결제 처리 중 문제가 발생했습니다. 잠시 후 다시 시도해 주세요.';

/** 토스페이먼츠 결제창 실패 코드 → 안내 문구 */
export const PAYMENT_FAIL_MESSAGES: Record<string, string> = {
  PAY_PROCESS_CANCELED: '결제를 취소하셨습니다.',
  PAY_PROCESS_ABORTED: '결제가 중간에 멈췄습니다. 다시 시도해 주세요.',
  REJECT_CARD_COMPANY: '카드사에서 결제를 거절했습니다. 카드 정보를 확인하거나 다른 카드로 시도해 주세요.',
  REJECT_CARD_PAYMENT: '카드 한도나 잔액을 확인해 주세요.',
  INVALID_CARD_EXPIRATION: '카드 유효기간을 확인해 주세요.',
  INVALID_STOPPED_CARD: '정지된 카드입니다. 다른 카드로 시도해 주세요.',
  EXCEED_MAX_DAILY_PAYMENT_COUNT: '하루 결제 가능 횟수를 넘었습니다.',
  EXCEED_MAX_PAYMENT_AMOUNT: '결제 가능 금액을 넘었습니다.',
  NOT_SUPPORTED_INSTALLMENT_PLAN_CARD_OR_MERCHANT: '이 카드는 할부 결제를 지원하지 않습니다.',
};

/** 화면에 표시할 오류 코드 — 영문 대문자·숫자·밑줄만, 60자까지 */
export function safeErrorCode(raw: string | null): string {
  const code = (raw ?? '').toUpperCase().replace(/[^A-Z0-9_]/g, '').slice(0, 60);
  return code || 'UNKNOWN_ERROR';
}

/** 오류 코드에 맞는 안내 문구. 모르는 코드면 기본 문구. */
export function getPaymentFailMessage(code: string): string {
  return PAYMENT_FAIL_MESSAGES[code] ?? DEFAULT_PAYMENT_FAIL_MESSAGE;
}
