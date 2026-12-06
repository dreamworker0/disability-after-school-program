/**
 * PaymentPage — 토스페이먼츠 API 개별 연동 V2 결제 페이지
 *
 * test_ck_... 키를 사용하는 API 개별 연동 방식.
 * 결제위젯(widgets)이 아닌 payment() 메서드로 직접 결제를 요청한다.
 * - 결제 성공 시 /payment/success 로 리다이렉트
 * - 결제 실패 시 /payment/fail 로 리다이렉트
 */
import { useEffect, useRef, useState } from 'react';
import { useAuth } from '../../hooks/useAuth';
import { useBeneficiaries } from '../../hooks/firestore/useBeneficiaries';
import { ArrowLeft, CreditCard, Building2, Smartphone, Users } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { httpsCallable } from 'firebase/functions';
import { firebaseFunctions } from '../../lib/firebase';
import { useToast } from '../../hooks/useToast';
import { loadTossSdk } from '../../lib/tossSdk';

// ─── 타입 선언 ────────────────────────────────────────────────
declare global {
  interface Window {
    TossPayments?: (clientKey: string) => {
      payment: (params: { customerKey: string }) => TossPaymentInstance;
    };
  }
}

interface TossPaymentInstance {
  requestPayment: (params: {
    method: string;
    amount: { value: number; currency: string };
    orderId: string;
    orderName: string;
    successUrl: string;
    failUrl: string;
    customerEmail?: string;
    customerName?: string;
    customerMobilePhone?: string;
  }) => Promise<void>;
}

// ─── 결제 수단 목록 ───────────────────────────────────────────
const PAYMENT_METHODS = [
  { id: 'CARD', label: '신용/체크카드', icon: CreditCard },
  { id: 'TRANSFER', label: '계좌이체', icon: Building2 },
  { id: 'MOBILE_PHONE', label: '휴대폰 결제', icon: Smartphone },
] as const;

type PaymentMethodId = typeof PAYMENT_METHODS[number]['id'];

/** createOrder Cloud Function 응답 — 서버가 확정한 주문 정보 */
interface CreateOrderResult {
  orderId: string;
  amount: number;
  orderName: string;
  beneficiaryCount: number;
}

const CLIENT_KEY = import.meta.env.VITE_TOSS_CLIENT_KEY as string;

// ─── 컴포넌트 ────────────────────────────────────────────────
export default function PaymentPage() {
  const { user, userData } = useAuth();
  const { beneficiaries, loading: benLoading } = useBeneficiaries(userData?.organizationId || undefined);
  const navigate = useNavigate();
  const { showToast } = useToast();
  const paymentRef = useRef<TossPaymentInstance | null>(null);

  const [sdkReady, setSdkReady] = useState(false);
  const [loading, setLoading] = useState(false);
  const [selectedMethod, setSelectedMethod] = useState<PaymentMethodId>('CARD');

  // 표시용 금액 — 실제 결제 금액은 서버(createOrder)가 확정한 값을 사용한다.
  // 서버와 같은 기준: 활성 이용자만 센다(종결·비활성 제외, 2026-11). 스키마가 isActive 누락을 true 로 채운다.
  const beneficiaryCount = beneficiaries.filter(b => b.isActive).length;
  const amount = beneficiaryCount * 5000;

  // SDK 초기화
  useEffect(() => {
    if (!user || !CLIENT_KEY) return;

    // SDK 는 이 페이지에서만 불러온다(예전에는 index.html 이 모든 화면에서 받았다).
    let cancelled = false;
    loadTossSdk()
      .then(() => {
        if (cancelled || !window.TossPayments) return;
        const tossPayments = window.TossPayments(CLIENT_KEY);
        paymentRef.current = tossPayments.payment({ customerKey: user.uid });
        setSdkReady(true);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        console.error('[PaymentPage] SDK 초기화 실패:', err);
        showToast('결제 모듈을 불러오지 못했습니다. 네트워크를 확인한 뒤 새로고침해 주세요.', 'error');
      });
    return () => { cancelled = true; };
  }, [user, showToast]);

  // 결제 요청
  const handlePayment = async () => {
    if (!paymentRef.current || loading) return;
    setLoading(true);

    try {
      // 1. 서버에 주문 사전 생성 요청 — 금액·orderId 를 서버가 확정한다.
      const createOrderFn = httpsCallable<Record<string, never>, CreateOrderResult>(
        firebaseFunctions,
        'createOrder'
      );
      const { data: order } = await createOrderFn({});

      // 2. 서버가 확정한 orderId·amount 로 토스 결제 요청
      const origin = window.location.origin;
      await paymentRef.current.requestPayment({
        method: selectedMethod,
        amount: { value: order.amount, currency: 'KRW' },
        orderId: order.orderId,
        orderName: order.orderName,
        successUrl: `${origin}/payment/success`,
        failUrl: `${origin}/payment/fail`,
        customerEmail: user?.email || undefined,
        customerName: userData?.name || undefined,
      });
    } catch (err) {
      // 주문 생성 실패 / 사용자 취소 등
      console.error('[PaymentPage] 결제 요청 실패:', err);
      const message = err instanceof Error ? err.message : '';
      // 토스 SDK 의 사용자 취소(코드: USER_CANCEL 등)는 토스트 생략, 그 외만 안내
      if (message && !/cancel/i.test(message)) {
        showToast(message || '결제를 시작할 수 없습니다. 잠시 후 다시 시도해 주세요.', 'error');
      }
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-surface-50 dark:bg-surface-900">
      {/* 헤더 */}
      <header className="sticky top-0 z-10 flex items-center gap-3 bg-white/80 dark:bg-surface-800/80 backdrop-blur-md border-b border-surface-200 dark:border-surface-700 px-4 py-3">
        <button
          onClick={() => navigate(-1)}
          className="p-2 rounded-lg hover:bg-surface-100 dark:hover:bg-surface-700 transition-colors"
          aria-label="뒤로가기"
        >
          <ArrowLeft size={20} />
        </button>
        <h1 className="text-lg font-bold text-surface-900 dark:text-surface-100">결제하기</h1>
      </header>

      <div className="max-w-lg mx-auto px-4 py-6 space-y-5">
        {/* 주문 요약 */}
        <div className="bg-white dark:bg-surface-800 rounded-2xl p-5 shadow-sm border border-surface-200 dark:border-surface-700">
          <h2 className="text-base font-semibold text-surface-900 dark:text-surface-100 mb-3 flex items-center gap-2">
            <Users size={18} className="text-surface-500" /> 주문 요약
          </h2>
          <div className="space-y-3 mb-4 text-sm">
            <div className="flex justify-between items-center text-surface-600 dark:text-surface-400">
              <span>서비스 이용료 (1인당)</span>
              <span>5,000원</span>
            </div>
            <div className="flex justify-between items-center text-surface-600 dark:text-surface-400">
              <span>결제 대상 이용자 수 (활성 이용자, 종결 제외)</span>
              <span>{benLoading ? '조회 중...' : `${beneficiaryCount}명`}</span>
            </div>
          </div>
          <div className="pt-4 border-t border-surface-100 dark:border-surface-700 flex justify-between items-center">
            <span className="font-medium text-surface-900 dark:text-surface-100">총 결제 금액</span>
            <span className="text-xl font-bold text-primary-600 dark:text-primary-400">
              {amount.toLocaleString()}원
            </span>
          </div>
        </div>

        {/* 결제 수단 선택 */}
        <div className="bg-white dark:bg-surface-800 rounded-2xl p-5 shadow-sm border border-surface-200 dark:border-surface-700">
          <h2 className="text-base font-semibold text-surface-900 dark:text-surface-100 mb-4">
            결제 수단
          </h2>
          <div className="grid grid-cols-3 gap-3">
            {PAYMENT_METHODS.map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                onClick={() => setSelectedMethod(id)}
                className={`flex flex-col items-center gap-2 p-4 rounded-xl border-2 transition-all ${
                  selectedMethod === id
                    ? 'border-blue-500 bg-blue-50 dark:bg-blue-900/20 text-blue-600 dark:text-blue-400'
                    : 'border-surface-200 dark:border-surface-600 text-surface-500 dark:text-surface-400 hover:border-surface-300 dark:hover:border-surface-500'
                }`}
              >
                <Icon size={22} />
                <span className="text-xs font-medium text-center leading-tight">{label}</span>
              </button>
            ))}
          </div>
        </div>

        {/* 결제 버튼 */}
        <button
          onClick={handlePayment}
          disabled={!sdkReady || loading}
          className="w-full py-4 rounded-2xl text-white font-semibold text-lg transition-all
            bg-blue-600 hover:bg-blue-700 active:scale-[0.98]
            disabled:bg-surface-300 disabled:dark:bg-surface-600 disabled:cursor-not-allowed
            dark:bg-blue-500 dark:hover:bg-blue-600"
        >
          {loading
            ? '결제 처리 중...'
            : !sdkReady || benLoading
            ? '준비 중...'
            : amount > 0 ? `${amount.toLocaleString()}원 결제하기` : '결제할 금액이 없습니다'}
        </button>

        <p className="text-center text-xs text-surface-400 dark:text-surface-500">
          테스트 모드에서는 실제 결제가 이루어지지 않습니다.
        </p>
      </div>
    </div>
  );
}
