/**
 * payment — 결제 도메인 공통 상수
 *
 * createOrder(주문 사전 생성)와 confirmPayment(승인)가 공유한다.
 * 클라이언트 PaymentPage 의 표시용 단가와 반드시 동일해야 한다.
 */

/** 이용자 1인당 월 이용료 (원). */
export const UNIT_PRICE_PER_BENEFICIARY = 5000;

/** 주문 유효 시간 (ms). 생성 후 이 시간이 지나면 승인 불가. */
export const ORDER_EXPIRY_MS = 15 * 60 * 1000; // 15분

/** 주문 상태 */
export type OrderStatus = "PENDING" | "PROCESSING" | "PAID";

/** orders/{orderId} 문서 구조 (서버 전용) */
export interface OrderDoc {
    orderId: string;
    uid: string;
    orgId: string;
    /** 주문 생성 시점에 확정한 결제 금액 (원). 승인 시 이 값과 대조한다. */
    amount: number;
    beneficiaryCount: number;
    unitPrice: number;
    orderName: string;
    status: OrderStatus;
    /** 승인 가능 만료 시각 (epoch ms) */
    expiresAt: number;
    /** PROCESSING 으로 선점한 시각 (epoch ms). 오래된 PROCESSING 을 복구 대상으로 판정할 때 쓴다. */
    processingAt?: number;
}

/**
 * PROCESSING 이 이 시간보다 오래되면 이전 승인 요청은 이미 끝났다고 본다 (ms).
 * confirmPayment 의 timeoutSeconds(30s)보다 충분히 길어야 진행 중인 요청을 가로채지 않는다.
 */
export const PROCESSING_STALE_MS = 60 * 1000;
