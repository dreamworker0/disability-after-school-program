import { test, expect } from '@playwright/test';

test.describe('오프라인 표시 & PWA', () => {
    // OfflineBanner 테스트는 CI headless 환경에서 offline 이벤트 전파가 
    // 브라우저 엔진에 따라 불안정(flaky)하므로 fixme 처리하고 단위 테스트에 위임합니다.
    test.fixme('OfflineBanner가 오프라인 상태에서 표시된다', async ({ page, context }) => {
        await page.goto('/');
        await page.waitForLoadState('networkidle');

        // 오프라인 시뮬레이션
        await context.setOffline(true);
        await page.waitForTimeout(1000);

        const banner = page.locator('[role="alert"]').filter({ hasText: '오프라인' });
        await expect(banner).toBeVisible({ timeout: 5000 });
        await expect(banner).toContainText('오프라인');

        // 온라인 복구
        await context.setOffline(false);
        await page.waitForTimeout(1000);

        const reconnected = page.locator('[role="status"]').filter({ hasText: '다시 연결' });
        await expect(reconnected).toBeVisible({ timeout: 5000 });
        await expect(reconnected).toContainText('다시 연결');
    });

    // 서비스 워커 등록은 E2E 로 검증하지 않는다 (2026-11 정리).
    // 예전 테스트는 `navigator.serviceWorker.ready !== undefined` 처럼 늘 참인 단언이라 아무것도 검증하지 못했다.
    // 실제로 단언해 보니 이 스펙이 여는 비로그인 랜딩(lightEntry)에서는 SW 가 **등록되지 않는다** —
    // registerSW 는 UpdatePrompt 에만 있고 UpdatePrompt 는 로그인 후 진입점(appEntry)에만 마운트된다.
    // 로그인 화면을 도는 에뮬레이터 E2E 는 dev 서버라 SW 가 없다. SW 동작은 프리캐시 목록 검사
    // (.agent/skills/add-pwa-feature R2 체크)와 실제 기기 확인에 맡긴다.

    test('manifest.json이 올바른 필드를 포함한다', async ({ page }) => {
        const response = await page.goto('/manifest.json');
        expect(response?.status()).toBe(200);
        const manifest = await response?.json();
        expect(manifest.name).toBeTruthy();
        expect(manifest.short_name).toBeTruthy();
        expect(manifest.start_url).toBeTruthy();
        expect(manifest.icons?.length).toBeGreaterThan(0);
    });
});
