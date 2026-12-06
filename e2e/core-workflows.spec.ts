import { expect, test } from '@playwright/test';

test('공개 랜딩에서 현재 서비스 제목과 로그인 동선을 제공한다', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveTitle(/장애 청소년 방과후 교실/);
  await expect(page.getByRole('button', { name: /로그인/ })).toBeVisible();
});

test('비로그인 사용자는 활동기록 경로를 사용할 수 없다', async ({ page }) => {
  await page.goto('/employee/my-records');
  await expect(page).not.toHaveURL(/\/employee\/my-records$/);
});
