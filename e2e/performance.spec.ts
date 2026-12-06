import { test, expect } from '@playwright/test';

test.describe('성능 기본 검증', () => {
    test('초기 페이지 로드가 5초 이내에 완료된다', async ({ page }) => {
        const start = Date.now();
        await page.goto('/', { waitUntil: 'domcontentloaded' });
        const loadTime = Date.now() - start;
        expect(loadTime).toBeLessThan(5000);
    });

    test('메타 태그가 존재한다', async ({ page }) => {
        await page.goto('/');
        // viewport 메타 태그
        const viewport = page.locator('meta[name="viewport"]');
        await expect(viewport).toHaveCount(1);
        // theme-color 메타 태그
        const themeColor = page.locator('meta[name="theme-color"]');
        await expect(themeColor).toHaveCount(1);
    });

    // 여기 있던 SW 등록 테스트(typeof === 'boolean' 단언)는 늘 참이라 지웠다 — 이유는 offline-pwa.spec.ts 주석 참고.
});
