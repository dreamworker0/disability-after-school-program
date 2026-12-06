/**
 * PaymentFail — 결제 실패 안내 페이지
 *
 * 결제위젯 결제 요청 실패 시 리다이렉트되는 페이지.
 * 쿼리 파라미터에서 에러 코드와 메시지를 표시한다.
 */
import { useSearchParams, useNavigate } from 'react-router-dom';
import { XCircle } from 'lucide-react';

export default function PaymentFail() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

  const errorCode = searchParams.get('code') || 'UNKNOWN_ERROR';
  const errorMessage = searchParams.get('message') || '결제 처리 중 문제가 발생했습니다.';

  return (
    <div className="min-h-screen bg-surface-50 dark:bg-surface-900 flex items-center justify-center px-4">
      <div className="max-w-md w-full bg-white dark:bg-surface-800 rounded-2xl p-8 shadow-lg border border-surface-200 dark:border-surface-700 text-center space-y-6">
        {/* 아이콘 */}
        <div className="w-16 h-16 mx-auto rounded-full bg-red-100 dark:bg-red-900/30 flex items-center justify-center">
          <XCircle size={40} className="text-red-600 dark:text-red-400" />
        </div>

        {/* 메시지 */}
        <h2 className="text-xl font-bold text-surface-900 dark:text-surface-100">
          결제에 실패했습니다
        </h2>
        <p className="text-surface-500 dark:text-surface-400">
          {decodeURIComponent(errorMessage)}
        </p>

        {/* 에러 코드 */}
        <div className="bg-surface-50 dark:bg-surface-700/50 rounded-xl px-4 py-3">
          <p className="text-xs text-surface-400 dark:text-surface-500">에러 코드</p>
          <p className="text-sm font-mono text-surface-700 dark:text-surface-300">
            {errorCode}
          </p>
        </div>

        {/* 버튼 */}
        <div className="flex gap-3">
          <button
            onClick={() => navigate('/')}
            className="flex-1 py-3 rounded-xl font-semibold transition-colors
              bg-surface-100 hover:bg-surface-200 text-surface-700
              dark:bg-surface-700 dark:hover:bg-surface-600 dark:text-surface-200"
          >
            홈으로
          </button>
          <button
            onClick={() => navigate('/payment')}
            className="flex-1 py-3 rounded-xl font-semibold transition-colors
              bg-blue-600 hover:bg-blue-700 text-white
              dark:bg-blue-500 dark:hover:bg-blue-600"
          >
            다시 시도
          </button>
        </div>
      </div>
    </div>
  );
}
