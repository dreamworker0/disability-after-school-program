import { useEffect, useState } from 'react';
import { Timestamp } from 'firebase/firestore';
import { useNavigate } from 'react-router-dom';
import { getUserPayments } from '../../lib/firestore';
import { useAuth } from '../../hooks/useAuth';
import { format } from 'date-fns';
import { Receipt, CreditCard, AlertCircle, Plus, Loader2 } from 'lucide-react';

interface PaymentData {
  id: string;
  paymentKey: string;
  orderId: string;
  totalAmount: number;
  method: string;
  status: string;
  requestedAt: string;
  approvedAt: string;
  uid: string;
  createdAt: Timestamp | string;
}

export default function PaymentHistoryPage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  
  const [payments, setPayments] = useState<PaymentData[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!user?.uid) return;

    const fetchPayments = async () => {
      try {
        setLoading(true);
        const fetched = await getUserPayments(user.uid);
        
        setPayments(fetched);
      } catch (err) {
        console.error('결제 내역 불러오기 실패:', err);
        // 에러를 무시하고 빈 배열로 처리하거나 에러 메시지 노출 (권한 문제 등의 가능성 고려)
        setError('결제 내역을 불러오지 못했습니다.');
      } finally {
        setLoading(false);
      }
    };

    fetchPayments();
  }, [user]);

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'DONE':
        return <span className="px-2.5 py-1 text-xs font-medium bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400 rounded-full">결제 완료</span>;
      case 'CANCELED':
        return <span className="px-2.5 py-1 text-xs font-medium bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400 rounded-full">취소됨</span>;
      default:
        return <span className="px-2.5 py-1 text-xs font-medium bg-surface-100 text-surface-700 dark:bg-surface-700 dark:text-surface-300 rounded-full">{status}</span>;
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center bg-white dark:bg-surface-800 p-6 rounded-2xl shadow-sm border border-surface-200 dark:border-surface-700">
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 bg-blue-50 dark:bg-blue-900/20 text-blue-600 dark:text-blue-400 rounded-xl flex items-center justify-center">
            <Receipt size={24} />
          </div>
          <div>
            <h1 className="text-xl font-bold text-surface-900 dark:text-white">결제 관리</h1>
            <p className="text-sm text-surface-500 dark:text-surface-400">서비스 이용료 결제 내역을 확인하고 결제할 수 있습니다.</p>
          </div>
        </div>
        <button
          onClick={() => navigate('checkout')}
          className="flex items-center gap-2 px-4 py-2.5 bg-blue-600 hover:bg-blue-700 text-white font-medium rounded-xl transition-colors shadow-sm"
        >
          <CreditCard size={18} />
          이용료 결제하기
        </button>
      </div>

      <div className="bg-white dark:bg-surface-800 rounded-2xl shadow-sm border border-surface-200 dark:border-surface-700 overflow-hidden">
        <div className="p-6 border-b border-surface-200 dark:border-surface-700">
          <h2 className="text-lg font-semibold text-surface-900 dark:text-white">결제 내역</h2>
        </div>

        <div className="p-0">
          {loading ? (
            <div className="p-12 flex flex-col items-center justify-center text-surface-400 gap-3">
              <Loader2 className="animate-spin" size={32} />
              <p>결제 내역을 불러오는 중...</p>
            </div>
          ) : error ? (
            <div className="p-12 flex flex-col items-center justify-center text-red-500 gap-3">
              <AlertCircle size={32} />
              <p>{error}</p>
            </div>
          ) : payments.length === 0 ? (
            <div className="p-12 flex flex-col items-center justify-center text-surface-400 gap-3">
              <Receipt size={48} className="opacity-20" />
              <p>결제 내역이 없습니다.</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-surface-50 dark:bg-surface-800/50 border-b border-surface-200 dark:border-surface-700">
                    <th className="py-4 px-6 text-sm font-medium text-surface-500 dark:text-surface-400 whitespace-nowrap">결제 일시</th>
                    <th className="py-4 px-6 text-sm font-medium text-surface-500 dark:text-surface-400 whitespace-nowrap">주문 번호</th>
                    <th className="py-4 px-6 text-sm font-medium text-surface-500 dark:text-surface-400 whitespace-nowrap">결제 수단</th>
                    <th className="py-4 px-6 text-sm font-medium text-surface-500 dark:text-surface-400 whitespace-nowrap text-right">금액</th>
                    <th className="py-4 px-6 text-sm font-medium text-surface-500 dark:text-surface-400 whitespace-nowrap text-center">상태</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-surface-200 dark:divide-surface-700">
                  {payments.map((payment) => (
                    <tr key={payment.id} className="hover:bg-surface-50/50 dark:hover:bg-surface-700/20 transition-colors">
                      <td className="py-4 px-6 text-sm text-surface-900 dark:text-surface-200 whitespace-nowrap">
                        {payment.approvedAt ? format(new Date(payment.approvedAt), 'yyyy-MM-dd HH:mm') : '-'}
                      </td>
                      <td className="py-4 px-6 text-sm text-surface-500 dark:text-surface-400 font-mono whitespace-nowrap">
                        {payment.orderId}
                      </td>
                      <td className="py-4 px-6 text-sm text-surface-900 dark:text-surface-200 whitespace-nowrap">
                        {payment.method || '알 수 없음'}
                      </td>
                      <td className="py-4 px-6 text-sm font-bold text-surface-900 dark:text-surface-100 text-right whitespace-nowrap">
                        {payment.totalAmount.toLocaleString()}원
                      </td>
                      <td className="py-4 px-6 text-center whitespace-nowrap">
                        {getStatusBadge(payment.status)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
