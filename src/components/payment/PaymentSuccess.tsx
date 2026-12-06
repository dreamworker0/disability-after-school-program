/**
 * PaymentSuccess — 결제 성공 후 승인 처리 페이지
 *
 * 결제위젯 결제 요청 성공 시 리다이렉트되는 페이지.
 * 쿼리 파라미터(paymentKey, orderId, amount)를 서버로 전달하여 결제를 최종 승인한다.
 */
import { useEffect, useState, useRef } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { httpsCallable } from 'firebase/functions';
import { firebaseFunctions } from '../../lib/firebase';
import { CheckCircle, AlertTriangle, Loader2 } from 'lucide-react';

type ConfirmResult = {
  success: boolean;
  payment?: {
    paymentKey: string;
    orderId: string;
    totalAmount: number;
    method: string;
    status: string;
  };
  error?: string;
};

export default function PaymentSuccess() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

  const [status, setStatus] = useState<'loading' | 'success' | 'error'>('loading');
  const [result, setResult] = useState<ConfirmResult | null>(null);

  const hasAttempted = useRef(false);

  useEffect(() => {
    if (hasAttempted.current) return;
    
    const paymentKey = searchParams.get('paymentKey');
    const orderId = searchParams.get('orderId');
    const amount = searchParams.get('amount');

    if (!paymentKey || !orderId || !amount) {
      setStatus('error');
      setResult({ success: false, error: '결제 정보가 누락되었습니다.' });
      return;
    }

    hasAttempted.current = true;

    const confirmPayment = async () => {
      try {
        const confirmFn = httpsCallable<
          { paymentKey: string; orderId: string; amount: number },
          ConfirmResult
        >(firebaseFunctions, 'confirmPayment');

        const response = await confirmFn({
          paymentKey,
          orderId,
          amount: Number(amount),
        });

        setResult(response.data);
        setStatus(response.data.success ? 'success' : 'error');
      } catch (err) {
        console.error('[PaymentSuccess] 결제 승인 실패:', err);
        setResult({
          success: false,
          error: err instanceof Error ? err.message : '결제 승인 중 오류가 발생했습니다.',
        });
        setStatus('error');
      }
    };

    confirmPayment();
  }, [searchParams]);

  return (
    <div className="min-h-screen bg-surface-50 dark:bg-surface-900 flex items-center justify-center px-4">
      <div className="max-w-md w-full bg-white dark:bg-surface-800 rounded-2xl p-8 shadow-lg border border-surface-200 dark:border-surface-700 text-center space-y-6">
        {/* 로딩 상태 */}
        {status === 'loading' && (
          <>
            <Loader2 size={56} className="mx-auto text-blue-500 animate-spin" />
            <h2 className="text-xl font-bold text-surface-900 dark:text-surface-100">
              결제 승인 중...
            </h2>
            <p className="text-surface-500 dark:text-surface-400">
              잠시만 기다려주세요. 결제를 확인하고 있습니다.
            </p>
          </>
        )}

        {/* 성공 상태 */}
        {status === 'success' && result?.payment && (
          <>
            <div className="w-16 h-16 mx-auto rounded-full bg-green-100 dark:bg-green-900/30 flex items-center justify-center">
              <CheckCircle size={40} className="text-green-600 dark:text-green-400" />
            </div>
            <h2 className="text-xl font-bold text-surface-900 dark:text-surface-100">
              결제가 완료되었습니다
            </h2>
            <div className="bg-surface-50 dark:bg-surface-700/50 rounded-xl p-4 space-y-2 text-left">
              <div className="flex justify-between text-sm">
                <span className="text-surface-500 dark:text-surface-400">주문번호</span>
                <span className="text-surface-800 dark:text-surface-200 font-mono text-xs">
                  {result.payment.orderId}
                </span>
              </div>
              <div className="flex justify-between text-sm">
                <span className="text-surface-500 dark:text-surface-400">결제수단</span>
                <span className="text-surface-800 dark:text-surface-200">
                  {result.payment.method}
                </span>
              </div>
              <div className="flex justify-between text-sm">
                <span className="text-surface-500 dark:text-surface-400">결제금액</span>
                <span className="text-lg font-bold text-primary-600 dark:text-primary-400">
                  {result.payment.totalAmount.toLocaleString()}원
                </span>
              </div>
            </div>
          </>
        )}

        {/* 에러 상태 */}
        {status === 'error' && (
          <>
            <div className="w-16 h-16 mx-auto rounded-full bg-red-100 dark:bg-red-900/30 flex items-center justify-center">
              <AlertTriangle size={40} className="text-red-600 dark:text-red-400" />
            </div>
            <h2 className="text-xl font-bold text-surface-900 dark:text-surface-100">
              결제 승인 실패
            </h2>
            <p className="text-surface-500 dark:text-surface-400">
              {result?.error || '알 수 없는 오류가 발생했습니다.'}
            </p>
          </>
        )}

        {/* 버튼 */}
        {status !== 'loading' && (
          <div className="flex gap-3">
            <button
              onClick={() => navigate('/')}
              className="flex-1 py-3 rounded-xl font-semibold transition-colors
                bg-surface-100 hover:bg-surface-200 text-surface-700
                dark:bg-surface-700 dark:hover:bg-surface-600 dark:text-surface-200"
            >
              홈으로
            </button>
            {status === 'error' && (
              <button
                onClick={() => navigate('/payment')}
                className="flex-1 py-3 rounded-xl font-semibold transition-colors
                  bg-blue-600 hover:bg-blue-700 text-white
                  dark:bg-blue-500 dark:hover:bg-blue-600"
              >
                다시 결제하기
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
