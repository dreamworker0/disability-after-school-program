/**
 * PaymentFail — 결제 실패 안내 페이지
 *
 * 결제위젯 결제 요청 실패 시 리다이렉트되는 페이지.
 *
 * ⚠️ 주소창의 `message` 는 화면에 쓰지 않는다(2026-12 보안 점검). 누구나 이 주소에
 * "아래 계좌로 직접 입금하세요" 같은 문구를 넣은 링크를 만들어 우리 앱 화면에 띄울 수 있었다.
 * 오류 코드별로 정해 둔 문구만 보여 주고, 코드는 영문 대문자·숫자·밑줄만 남긴다.
 */
import { useSearchParams, useNavigate } from 'react-router-dom';
import { XCircle } from 'lucide-react';
import { getPaymentFailMessage, safeErrorCode } from './paymentFailMessages';


export default function PaymentFail() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

  const errorCode = safeErrorCode(searchParams.get('code'));
  const errorMessage = getPaymentFailMessage(errorCode);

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
        <p role="alert" className="text-surface-500 dark:text-surface-400">
          {errorMessage}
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
