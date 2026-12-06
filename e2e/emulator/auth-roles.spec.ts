import { test, expect } from '@playwright/test';
import { signInAs, signOut } from './helpers';

// 실제 Firebase Auth 에뮬레이터 + firestore.rules(Custom Claims)를 통과하는
// 역할별 로그인/라우팅 보호망. mock 인증(e2e/*.spec.ts)과 달리
// useUserSync → 토큰 클레임 → AuthGuard 의 전체 파이프라인을 검증한다.
test.describe('에뮬레이터 인증 — 역할별 로그인과 라우팅', () => {
    test('관리자는 로그인 후 관리자 대시보드에 도착한다', async ({ page }) => {
        await signInAs(page, 'admin');
        await expect(page).toHaveURL(/\/admin/);
        await expect(page.getByRole('heading', { name: '대시보드' })).toBeVisible({ timeout: 15000 });
    });

    test('지원사는 로그인 후 오늘 화면에 도착한다', async ({ page }) => {
        await signInAs(page, 'employee');
        await expect(page).toHaveURL(/\/employee/);
    });

    test('비로그인 상태로 /admin 접근 시 로그인 페이지로 보낸다', async ({ page }) => {
        await page.goto('/admin/dashboard');
        await page.waitForURL(/\/(login)?$/, { timeout: 15000 });
    });

    test('지원사가 /admin 접근 시 자신의 대시보드로 돌려보낸다', async ({ page }) => {
        await signInAs(page, 'employee');
        await page.goto('/admin/dashboard');
        await page.waitForURL(/\/employee/, { timeout: 15000 });
    });

    test('로그아웃하면 보호 라우트에서 로그인 페이지로 이동한다', async ({ page }) => {
        await signInAs(page, 'admin');
        await signOut(page);
        await page.waitForURL(/\/(login)?$/, { timeout: 15000 });
    });
});
