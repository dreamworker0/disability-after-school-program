import { test, expect } from '@playwright/test';
import { gotoWithRetry, signInAs } from './helpers';

// 기관 직인 기능 E2E: 설정에서 직인 업로드(→ organizations 문서에 data URI 저장) 후
// 활동 기록지 미리보기 푸터에 직인이 렌더되고 '직인 포함' 토글이 노출되는지 검증한다.

// 작은 빨간 사각형 PNG(8x8) — 업로드 파이프라인(imageCompression→data URI) 검증용.
const RED_PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAYAAADED76LAAAAFElEQVR42mP8z/C/noEIwDiqkL4KAU2hA1Wc8mUAAAAAAElFTkSuQmCC';

test('기관 직인: 설정 업로드 → 기록지 미리보기 푸터 렌더', async ({ page }) => {
  await signInAs(page, 'admin');

  // 1) 설정 화면에서 직인 업로드
  await gotoWithRetry(page, '/admin/settings');
  const fileInput = page.getByLabel('기관 직인 이미지 업로드');
  await expect(fileInput).toBeAttached({ timeout: 15000 });
  await fileInput.setInputFiles({
    name: 'seal.png',
    mimeType: 'image/png',
    buffer: Buffer.from(RED_PNG_BASE64, 'base64'),
  });

  // 업로드(압축→data URI→organizations 저장) 후 미리보기 이미지가 노출되어야 한다.
  await expect(page.getByAltText('등록된 기관 직인')).toBeVisible({ timeout: 20000 });
  await page.screenshot({ path: 'e2e/emulator/.artifacts/seal-settings.png', fullPage: false });

  // 2) 활동 기록지 미리보기에서 직인 토글 + 푸터 직인 렌더 확인
  await gotoWithRetry(page, '/admin/monthly-activity-report');
  // 시드된 이용자(홍길동)의 '출력 화면' 버튼 클릭 → 미리보기 모달 오픈
  // 데스크톱 테이블(tr) 뷰와 모바일 카드(role=button) 뷰가 DOM에 동시 존재하고
  // CSS(sm:hidden / hidden sm:block)로 한쪽만 보이므로, :visible로 보이는 쪽만 고른다.
  // 행 중앙 클릭은 비동기로 렌더되는 검수 버튼('결제누락 N건')이 대신 눌려
  // 기록 상세 모달이 열리는 경합이 있으므로, 반드시 명시적 버튼을 클릭한다.
  const openPreview = page
    .getByRole('row', { name: /홍길동/ })
    .getByRole('button', { name: '출력 화면' })
    .or(page.getByRole('button', { name: /홍길동 출력 화면 열기/ }))
    .and(page.locator(':visible'));
  await expect(openPreview).toBeVisible({ timeout: 20000 });
  await openPreview.click();

  // '직인 포함' 토글(기본 ON) + 푸터 직인 이미지
  await expect(page.getByLabel('출력물에 기관 직인 포함')).toBeVisible({ timeout: 20000 });
  const sealStamp = page.locator('img.seal-stamp');
  await expect(sealStamp.first()).toBeVisible({ timeout: 20000 });

  await page.screenshot({ path: 'e2e/emulator/.artifacts/seal-preview.png', fullPage: false });

  // 푸터의 직인 도장 자체를 보이도록 스크롤해 추가 캡처
  await sealStamp.first().scrollIntoViewIfNeeded();
  await page.waitForTimeout(300);
  await page.screenshot({ path: 'e2e/emulator/.artifacts/seal-footer.png', fullPage: false });
});
