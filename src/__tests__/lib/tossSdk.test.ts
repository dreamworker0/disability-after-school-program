import { describe, it, expect, beforeEach, vi } from 'vitest';

const SDK_SELECTOR = 'script[src="https://js.tosspayments.com/v2/standard"]';

// 모듈 안의 캐시(loading)를 매 테스트 초기화하려고 매번 새로 불러온다
async function freshLoader() {
    vi.resetModules();
    return (await import('../../lib/tossSdk')).loadTossSdk;
}

describe('loadTossSdk — 결제 페이지에서만 토스 SDK 를 불러온다', () => {
    beforeEach(() => {
        document.head.querySelectorAll(SDK_SELECTOR).forEach(el => el.remove());
        delete (window as { TossPayments?: unknown }).TossPayments;
    });

    it('스크립트를 한 번만 붙이고, 로드되면 resolve 한다', async () => {
        const loadTossSdk = await freshLoader();
        const first = loadTossSdk();
        const second = loadTossSdk();
        const scripts = document.head.querySelectorAll<HTMLScriptElement>(SDK_SELECTOR);
        expect(scripts).toHaveLength(1);

        (window as { TossPayments?: unknown }).TossPayments = vi.fn();
        scripts[0].onload?.(new Event('load'));
        await expect(first).resolves.toBeUndefined();
        await expect(second).resolves.toBeUndefined();
    });

    it('이미 로드돼 있으면 스크립트를 붙이지 않는다', async () => {
        const loadTossSdk = await freshLoader();
        (window as { TossPayments?: unknown }).TossPayments = vi.fn();
        await expect(loadTossSdk()).resolves.toBeUndefined();
        expect(document.head.querySelectorAll(SDK_SELECTOR)).toHaveLength(0);
    });

    it('로드 실패면 reject 하고, 다음 호출에서 다시 시도한다', async () => {
        const loadTossSdk = await freshLoader();
        const failed = loadTossSdk();
        document.head.querySelector<HTMLScriptElement>(SDK_SELECTOR)!.onerror?.(new Event('error'));
        await expect(failed).rejects.toThrow('결제 모듈을 불러오지 못했습니다.');
        expect(document.head.querySelectorAll(SDK_SELECTOR)).toHaveLength(0);

        loadTossSdk();
        expect(document.head.querySelectorAll(SDK_SELECTOR)).toHaveLength(1);
    });
});
