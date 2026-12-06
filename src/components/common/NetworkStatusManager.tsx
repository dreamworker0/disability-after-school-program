import { useEffect } from 'react';
import { toast } from '../../lib/toast';

export default function NetworkStatusManager() {
    useEffect(() => {
        if (typeof window === 'undefined') return;

        const handleOnline = () => {
            toast.success('네트워크가 다시 연결되었습니다. 데이터가 동기화됩니다.', {
                id: 'network-status',
                duration: 4000,
            });
        };

        const handleOffline = () => {
            toast.error('오프라인 상태입니다. 변경사항은 로컬에 임시 저장됩니다.', {
                id: 'network-status',
                duration: 5000,
            });
        };

        window.addEventListener('online', handleOnline);
        window.addEventListener('offline', handleOffline);

        return () => {
            window.removeEventListener('online', handleOnline);
            window.removeEventListener('offline', handleOffline);
        };
    }, []);

    // 이 컴포넌트는 UI를 그리지 않고 이벤트 리스너만 관리
    return null;
}
