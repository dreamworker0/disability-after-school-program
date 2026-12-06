import { describe, it, expect, vi } from 'vitest';

// sentry.ts 가 불러오는 지연 로더·토스트는 이 판정 함수와 무관하다
vi.mock('../../lib/sentryLazy', () => ({ withSentry: vi.fn() }));
vi.mock('../../lib/toast', () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

import { isSdkInternalError } from '../../lib/sentry';

const frame = (filename: string) => ({ filename });

describe('isSdkInternalError — Sentry beforeSend 의 Firebase SDK 노이즈 판정', () => {
    it('에러가 난 곳(마지막 프레임)이 Firebase 번들이면 SDK 내부 에러로 본다', () => {
        expect(isSdkInternalError([
            frame('https://app.example/assets/index-abc.js'),
            frame('https://app.example/assets/firebase-db-xyz.js'),
        ])).toBe(true);
    });

    it('reCAPTCHA 내부 에러도 버린다', () => {
        expect(isSdkInternalError([frame('https://www.google.com/recaptcha/releases/x/recaptcha__ko.js')])).toBe(true);
    });

    it('onSnapshot 콜백 안의 앱 코드 에러는 바깥에 SDK 프레임이 있어도 남긴다 (예전에는 버려졌다)', () => {
        expect(isSdkInternalError([
            frame('https://app.example/assets/firebase-db-xyz.js'), // SDK 가 콜백을 부른 바깥 프레임
            frame('https://app.example/assets/useTodayDashboard-123.js'), // 실제로 터진 앱 코드
        ])).toBe(false);
    });

    it('프레임 정보가 없으면 버리지 않는다', () => {
        expect(isSdkInternalError(undefined)).toBe(false);
        expect(isSdkInternalError([])).toBe(false);
        expect(isSdkInternalError([{}])).toBe(false);
    });
});
