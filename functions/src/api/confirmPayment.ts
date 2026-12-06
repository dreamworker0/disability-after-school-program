/**
 * confirmPayment — 토스페이먼츠 결제 승인 Cloud Function
 *
 * 클라이언트에서 결제 인증이 완료된 후, paymentKey·orderId·amount를
 * 전달받아 토스페이먼츠 결제 승인 API를 호출한다.
 *
 * 보안 사항:
 * - 시크릿 키는 서버에서만 사용 (절대 클라이언트 노출 금지)
 * - 금액 위변조 방지: createOrder 가 사전 생성한 orders/{orderId} 문서의
 *   확정 금액과 대조한다. 클라이언트가 보낸 amount 도 이 값과 일치해야 한다.
 *   (이로써 결제 요청~승인 사이 이용자 수 변동과 금액 위조를 모두 방어한다.)
 * - 중복 승인 방지: 트랜잭션으로 주문 상태를 PENDING → PROCESSING 으로 선점하고,
 *   승인 성공 시 PAID 로 확정한다. 이미 PAID 인 주문은 멱등 성공으로 응답한다.
 * - 멈춘 주문 복구: 토스 승인 후 저장이 끝내 실패하면 주문이 PROCESSING 에 남는다.
 *   PROCESSING 이 PROCESSING_STALE_MS 보다 오래된 주문이 다시 들어오면 토스에 주문번호로
 *   결제를 조회해, 승인 완료면 결제 내역을 저장하고 PAID 로 확정한다(결제 성공 화면
 *   새로고침이 곧 복구 경로). 승인되지 않았으면 PENDING 으로 되돌려 재시도를 허용한다.
 * - Firebase Auth 인증 필수
 */
import { onCall, HttpsError } from "firebase-functions/v2/https";
import { defineSecret } from "firebase-functions/params";
import { getFirestore, FieldValue } from "firebase-admin/firestore";
import type { DocumentReference, Firestore } from "firebase-admin/firestore";
import { log } from "../utils/helpers";
import { checkRateLimitByUid } from "../utils/rateLimit";
import { RATE_LIMITS } from "../utils/constants";
import { captureError } from "../utils/sentry";
import { PROCESSING_STALE_MS, type OrderDoc } from "../utils/payment";

// 결제 비밀키 — Secret Manager 로 관리. 배포 전 `firebase functions:secrets:set TOSS_SECRET_KEY` 필요.
const TOSS_SECRET_KEY = defineSecret("TOSS_SECRET_KEY");

interface ConfirmPaymentRequest {
    paymentKey: string;
    orderId: string;
    amount: number;
}

interface TossPaymentResponse {
    paymentKey: string;
    orderId: string;
    totalAmount: number;
    method: string;
    status: string;
    requestedAt: string;
    approvedAt: string;
    [key: string]: unknown;
}

const TOSS_API = "https://api.tosspayments.com/v1/payments";
const PERSIST_ATTEMPTS = 3;

/**
 * 결제 내역 저장 + 주문 PAID 확정. 일시 장애에 대비해 몇 번 재시도한다.
 * 끝내 실패하면 false — 주문은 PROCESSING 에 남고, 다음 승인 요청이 복구 경로로 처리한다.
 */
async function persistPaid(
    db: Firestore,
    orderRef: DocumentReference,
    payment: TossPaymentResponse,
    uid: string
): Promise<boolean> {
    for (let attempt = 1; attempt <= PERSIST_ATTEMPTS; attempt++) {
        try {
            const batch = db.batch();
            batch.set(db.collection("payments").doc(payment.orderId), {
                paymentKey: payment.paymentKey,
                orderId: payment.orderId,
                totalAmount: payment.totalAmount,
                method: payment.method,
                status: payment.status,
                requestedAt: payment.requestedAt,
                approvedAt: payment.approvedAt,
                uid,
                createdAt: FieldValue.serverTimestamp(),
            });
            batch.update(orderRef, { status: "PAID", paidAt: FieldValue.serverTimestamp() });
            await batch.commit();
            return true;
        } catch (dbErr) {
            log("ERROR", "confirmPayment", `결제 내역 Firestore 저장 실패 (${attempt}/${PERSIST_ATTEMPTS})`, {
                error: (dbErr as Error).message,
                orderId: payment.orderId,
            });
            if (attempt === PERSIST_ATTEMPTS) {
                captureError(dbErr, {
                    fn: "confirmPayment",
                    orderId: payment.orderId,
                    note: "토스 승인 완료 후 저장 실패 — 주문 PROCESSING 잔류. 같은 주문의 재요청(성공 화면 새로고침) 시 자동 복구된다.",
                });
            }
        }
    }
    return false;
}

function toPaymentResult(payment: TossPaymentResponse) {
    return {
        success: true,
        payment: {
            paymentKey: payment.paymentKey,
            orderId: payment.orderId,
            totalAmount: payment.totalAmount,
            method: payment.method,
            status: payment.status,
        },
    };
}

export const confirmPayment = onCall(
    {
        region: "asia-northeast3",
        timeoutSeconds: 30,
        memory: "256MiB",
        enforceAppCheck: false,
        cors: true,
        secrets: [TOSS_SECRET_KEY],
    },
    async (request) => {
        // 1. 인증 검증
        if (!request.auth) {
            throw new HttpsError("unauthenticated", "인증이 필요합니다.");
        }
        const uid = request.auth.uid;

        // 외부 토스 API 호출·트랜잭션 선점 전에 남용·비용 증폭을 차단 (App Check off 대체 통제).
        await checkRateLimitByUid("confirmPayment", uid, RATE_LIMITS.confirmPayment.max, RATE_LIMITS.confirmPayment.windowSec);

        const { paymentKey, orderId, amount } = request.data as ConfirmPaymentRequest;

        // 2. 필수 파라미터 검증
        if (!paymentKey || !orderId || !amount) {
            throw new HttpsError(
                "invalid-argument",
                "paymentKey, orderId, amount는 필수입니다."
            );
        }
        if (typeof amount !== "number" || amount <= 0) {
            throw new HttpsError("invalid-argument", "amount는 0보다 큰 숫자여야 합니다.");
        }

        const db = getFirestore();
        const orderRef = db.collection("orders").doc(orderId);

        // 3. 주문 대조 + 상태 선점 (트랜잭션)
        //    - 주문이 본인 것인지, 만료되지 않았는지, 금액이 확정 금액과 일치하는지 검증
        //    - 이미 PAID 면 멱등 성공으로 응답, 진행 중인 PROCESSING 이면 동시 승인 차단
        //    - 오래된 PROCESSING 은 복구 대상으로 재선점(processingAt 갱신)해 동시 복구를 막는다
        const claim = await db.runTransaction(async (tx): Promise<"PAID" | "CLAIMED" | "RECOVER"> => {
            const snap = await tx.get(orderRef);
            if (!snap.exists) {
                throw new HttpsError("not-found", "주문 정보를 찾을 수 없습니다. 다시 시도해 주세요.");
            }
            const order = snap.data() as OrderDoc;

            if (order.uid !== uid) {
                throw new HttpsError("permission-denied", "본인의 주문이 아닙니다.");
            }
            if (order.amount !== amount) {
                log("WARNING", "confirmPayment", "결제 금액 불일치 — 승인 거부", {
                    orderId,
                    clientAmount: amount,
                    orderAmount: order.amount,
                });
                throw new HttpsError(
                    "failed-precondition",
                    "결제 금액이 올바르지 않습니다. 페이지를 새로고침한 뒤 다시 시도해 주세요."
                );
            }

            // 이미 승인 완료된 주문 → 멱등 성공
            if (order.status === "PAID") {
                return "PAID";
            }
            if (order.status === "PROCESSING") {
                // processingAt 이 없는 PROCESSING 은 이 필드 도입 전의 멈춘 주문 → 복구 대상
                const stale = !order.processingAt || Date.now() - order.processingAt >= PROCESSING_STALE_MS;
                if (!stale) {
                    // 다른 요청이 승인 처리 중
                    throw new HttpsError("aborted", "이미 결제가 처리 중입니다. 잠시 후 다시 확인해 주세요.");
                }
                tx.update(orderRef, { processingAt: Date.now() });
                return "RECOVER";
            }
            // PENDING 상태에서만 만료 검증 후 선점
            if (order.expiresAt < Date.now()) {
                throw new HttpsError(
                    "deadline-exceeded",
                    "주문 유효 시간이 만료되었습니다. 다시 결제를 시작해 주세요."
                );
            }

            tx.update(orderRef, { status: "PROCESSING", processingAt: Date.now() });
            return "CLAIMED";
        });

        // 이미 결제된 주문이면 토스 재호출 없이 즉시 성공 응답
        if (claim === "PAID") {
            const paid = (await db.collection("payments").doc(orderId).get()).data();
            return {
                success: true,
                payment: {
                    paymentKey: paid?.paymentKey ?? paymentKey,
                    orderId,
                    totalAmount: paid?.totalAmount ?? amount,
                    method: paid?.method ?? "",
                    status: paid?.status ?? "DONE",
                },
            };
        }

        // 4. 토스페이먼츠 결제 승인 API 호출
        // trim() 필수: Secret Manager 에 값을 넣을 때 후행 개행이 섞여 들어가기 쉽고
        // (CLI 파이프·에디터 저장 등), 그대로 Basic 인증에 넣으면 토스가 401 로 거부한다.
        // 원인이 인증 헤더라는 게 로그에 드러나지 않아 진단이 오래 걸리는 부류의 버그다.
        const secretKey = TOSS_SECRET_KEY.value().trim();
        const authHeader = `Basic ${Buffer.from(`${secretKey}:`).toString("base64")}`;

        // 3-1. 멈춘 PROCESSING 복구 — 이전 승인이 토스에서 완료됐는지 주문번호로 조회
        if (claim === "RECOVER") {
            let lookup: Response;
            try {
                lookup = await fetch(`${TOSS_API}/orders/${encodeURIComponent(orderId)}`, {
                    headers: { Authorization: authHeader },
                });
            } catch (fetchErr) {
                // 조회 실패 → PROCESSING 유지 (다음 요청이 다시 복구를 시도한다)
                log("ERROR", "confirmPayment", "멈춘 주문 복구 — 토스 결제 조회 실패", {
                    error: (fetchErr as Error).message,
                    orderId,
                });
                throw new HttpsError("unavailable", "결제 서버에 연결할 수 없습니다. 잠시 후 다시 확인해 주세요.");
            }
            const found = lookup.ok ? ((await lookup.json()) as TossPaymentResponse) : null;

            if (found?.status === "DONE") {
                if (found.totalAmount !== amount) {
                    // 확정 금액과 다른 승인 — 자동 처리하지 않고 사람이 확인하도록 남긴다
                    captureError(new Error("멈춘 주문 복구 — 토스 승인 금액 불일치"), {
                        fn: "confirmPayment", orderId, orderAmount: amount, tossAmount: found.totalAmount,
                    });
                    throw new HttpsError("failed-precondition", "결제 금액 확인이 필요합니다. 고객센터로 문의해 주세요.");
                }
                if (!(await persistPaid(db, orderRef, found, uid))) {
                    // 승인은 확인됐지만 저장이 또 실패 — 결제는 완료이므로 성공으로 응답
                    log("ERROR", "confirmPayment", "멈춘 주문 복구 — 저장 재실패", { orderId });
                } else {
                    log("INFO", "confirmPayment", `멈춘 주문 복구 완료: ${orderId} (${found.totalAmount}원)`);
                }
                return toPaymentResult(found);
            }

            // 토스에 승인 완료 결제가 없다(404·미승인·취소 등) → 이전 시도는 완료되지 않았다
            if (!lookup.ok && lookup.status !== 404) {
                log("ERROR", "confirmPayment", "멈춘 주문 복구 — 토스 결제 조회 오류", { orderId, status: lookup.status });
                throw new HttpsError("unavailable", "결제 상태를 확인할 수 없습니다. 잠시 후 다시 확인해 주세요.");
            }
            await orderRef.update({ status: "PENDING" }).catch(() => undefined);
            log("WARNING", "confirmPayment", "멈춘 주문 복구 — 승인 내역 없음, PENDING 으로 되돌림", {
                orderId, tossStatus: found?.status ?? `HTTP ${lookup.status}`,
            });
            throw new HttpsError("aborted", "이전 결제 시도가 완료되지 않았습니다. 다시 시도해 주세요.");
        }

        let tossResponse: Response;
        try {
            tossResponse = await fetch(`${TOSS_API}/confirm`, {
                method: "POST",
                headers: {
                    Authorization: authHeader,
                    "Content-Type": "application/json",
                },
                body: JSON.stringify({ paymentKey, orderId, amount }),
            });
        } catch (fetchErr) {
            // 외부 호출 실패 → 주문 상태를 PENDING 으로 되돌려 재시도 허용
            await orderRef.update({ status: "PENDING" }).catch(() => undefined);
            log("ERROR", "confirmPayment", "토스페이먼츠 API 호출 실패", {
                error: (fetchErr as Error).message,
            });
            throw new HttpsError("unavailable", "결제 서버에 연결할 수 없습니다.");
        }

        const responseData = (await tossResponse.json()) as TossPaymentResponse & {
            code?: string;
            message?: string;
        };

        // 5. 결제 승인 실패 처리 → 주문 상태 복구
        if (!tossResponse.ok) {
            await orderRef.update({ status: "PENDING" }).catch(() => undefined);
            log("WARNING", "confirmPayment", "결제 승인 실패", {
                status: tossResponse.status,
                code: responseData.code,
                message: responseData.message,
                orderId,
            });
            throw new HttpsError(
                "aborted",
                responseData.message || "결제 승인에 실패했습니다."
            );
        }

        // 6. 결제 내역 저장 + 주문 PAID 확정 (재시도 포함).
        //    끝내 실패해도 결제는 이미 승인됐으므로 성공으로 응답한다 — 주문은 PROCESSING 에 남고
        //    같은 주문의 다음 요청이 3-1 복구 경로로 PAID 를 확정한다.
        await persistPaid(db, orderRef, responseData, uid);

        log("INFO", "confirmPayment", `결제 승인 완료: ${orderId} (${responseData.totalAmount}원)`);

        return toPaymentResult(responseData);
    }
);
