import { create } from 'zustand';

export type ToastType = 'info' | 'success' | 'warning' | 'error';

export interface ToastOptions {
    duration?: number;
    actionLabel?: string;
    onAction?: () => void;
    /** 같은 key의 토스트가 떠 있으면 새 토스트로 교체한다 (자동 저장 알림 연속 표시 방지). */
    key?: string;
}

export interface ToastItem {
    id: number;
    key: string | null;
    message: string;
    type: ToastType;
    actionLabel: string | null;
    onAction: (() => void) | null;
}

interface ToastState {
    toasts: ToastItem[];
    showToast: (message: string, type?: ToastType, options?: number | ToastOptions) => void;
    removeToast: (id: number) => void;
}

export const useToastStore = create<ToastState>((set) => ({
    toasts: [],
    showToast: (message, type = 'info', options = 3000) => {
        const id = Date.now() + Math.random();
        const config: Required<Pick<ToastOptions, 'duration'>> & ToastOptions =
            typeof options === 'number'
                ? { duration: options }
                : { duration: 5000, ...options };

        const key = config.key ?? null;
        set((state) => ({
            toasts: [...state.toasts.filter(t => key === null || t.key !== key), {
                id,
                key,
                message,
                type,
                actionLabel: config.actionLabel || null,
                onAction: config.onAction || null,
            }]
        }));

        setTimeout(() => {
            set((state) => ({
                toasts: state.toasts.filter(t => t.id !== id)
            }));
        }, config.duration);
    },
    removeToast: (id) => set((state) => ({
        toasts: state.toasts.filter(t => t.id !== id)
    })),
}));
