/**
 * React 트리 밖(유틸리티·훅 내부 비동기 흐름)에서 쓰는 토스트 진입점.
 *
 * 화면에 실제로 그려지는 토스트는 useToastStore + ToastProviderWrapper 하나뿐이다.
 * 예전에는 일부 파일이 react-hot-toast를 직접 호출했지만 <Toaster />가 한 번도 마운트되지 않아
 * 그 알림이 전부 화면에 나오지 않았다 (2026-11 확인). 같은 일이 반복되지 않게 이 모듈로 일원화한다.
 *
 * 컴포넌트 안에서는 useToast()를 쓰고, 그 밖에서는 이 모듈의 toast를 쓴다.
 */
import { useToastStore } from '../store/useToastStore';

export interface LibToastOptions {
    /** 같은 id의 토스트가 떠 있으면 교체한다. */
    id?: string;
    duration?: number;
}

const SUCCESS_DURATION = 3000;
const ERROR_DURATION = 5000;

function show(message: string, type: 'success' | 'error', fallbackDuration: number, options?: LibToastOptions) {
    useToastStore.getState().showToast(message, type, {
        duration: options?.duration ?? fallbackDuration,
        key: options?.id,
    });
}

export const toast = {
    success: (message: string, options?: LibToastOptions) => show(message, 'success', SUCCESS_DURATION, options),
    error: (message: string, options?: LibToastOptions) => show(message, 'error', ERROR_DURATION, options),
};

export default toast;
