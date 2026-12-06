// 사용 중인 프로그램 삭제 경고 (Part 1) 검증.
// 외부 프로그램 + 그 프로그램을 사용하는 활동계획을 시드한 뒤, 분류표에서
// 삭제를 시도하면 "사용 중" 경고가 뜨는지 확인한다. (countProgramUsage 쿼리 +
// handleDelete 경고 게이트 + confirm 다이얼로그를 에뮬레이터에 대해 end-to-end로 확인)
import { test, expect } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { signInAs } from './helpers';

const PROGRAM_NAME = '걷기운동(E2E)';
const UNUSED_PROGRAM_NAME = '뜨개질(E2E미사용)';

test.beforeAll(async () => {
  // firebase-admin 을 playwright 로더 컨텍스트에서 import 하면 gaxios→uuid(ESM override)
  // require 링킹이 깨지므로, 시드 쓰기는 별도 tsx 프로세스로 실행한다.
  const setup = fileURLToPath(new URL('./program-delete-in-use.setup.ts', import.meta.url));
  execFileSync('npx', ['tsx', setup], { stdio: 'inherit', shell: true });
});

test('사용 중인 외부 프로그램 삭제 시 "사용 중" 경고가 뜬다', async ({ page }) => {
  await signInAs(page, 'admin');

  for (let i = 1; ; i++) {
    try { await page.goto('/admin/programs'); break; }
    catch (e) { if (i < 3 && String(e).includes('ERR_ABORTED')) { await page.waitForTimeout(1000); continue; } throw e; }
  }

  await expect(page.getByRole('button', { name: `${PROGRAM_NAME} 프로그램 선택` }))
    .toBeVisible({ timeout: 20000 });

  await page.getByRole('button', { name: `${PROGRAM_NAME} 삭제` }).click();

  // 사용 중 경고 (활동계획 1건, 활동기록 0건)
  await expect(page.getByText('사용 중인 프로그램')).toBeVisible({ timeout: 10000 });
  await expect(page.getByText(/활동계획\s*1건/)).toBeVisible();
  await expect(page.getByRole('button', { name: '그래도 삭제' })).toBeVisible();
});

test('사용되지 않는 프로그램은 경고 없이 일반 삭제 확인이 뜬다', async ({ page }) => {
  await signInAs(page, 'admin');

  for (let i = 1; ; i++) {
    try { await page.goto('/admin/programs'); break; }
    catch (e) { if (i < 3 && String(e).includes('ERR_ABORTED')) { await page.waitForTimeout(1000); continue; } throw e; }
  }

  await expect(page.getByRole('button', { name: `${UNUSED_PROGRAM_NAME} 프로그램 선택` }))
    .toBeVisible({ timeout: 20000 });

  await page.getByRole('button', { name: `${UNUSED_PROGRAM_NAME} 삭제` }).click();

  // 일반 삭제 확인 (사용 중 경고가 아님)
  await expect(page.getByText('삭제 확인')).toBeVisible({ timeout: 10000 });
  await expect(page.getByText('사용 중인 프로그램')).toHaveCount(0);
});
