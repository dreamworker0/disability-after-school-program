/**
 * 인정결제 기준(결제율 임계) 기능 E2E — 에뮬레이터.
 *  (1) 설정 → 인정결제 기준 설정에서 단계(80%) 추가가 저장·유지되는지 (firestore.rules 적용 확인)
 *  (2) 통계 → 당사자별 누적 현황 표에 기준시간·결제율 단계가 표시되고 합계가 일관되는지
 *
 * 통계 표는 해당 월 바우처 결제가 있어야 렌더되므로, beforeAll 에서 당월 바우처 2건을 시드한다.
 *  - 정산갑: 110h 결제 → 기준 80%(132h*0.8=105.6h) 달성(✓)
 *  - 정산을: 100h 결제 → 기준 미달(✗)
 *
 * ⚠️ 공유 시드 이용자(홍길동/김이음)에 바우처를 붙이면 그 이용자에게 '결제누락' 불일치가 생겨
 *    다른 스펙(seal: 홍길동 기록지 미리보기)의 행 클릭 동작이 바뀐다. 따라서 이 스펙은
 *    전용 이용자(정산갑/정산을)를 직접 시드하고 afterAll 에서 정리해 다른 스펙과 격리한다.
 */
import { test, expect } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { gotoWithRetry, signInAs } from './helpers';

const now = new Date();
// 인정결제 기준을 저장하지 않은 '과거 달' — 기본 80% 폴백 검증용 (당월 시드는 setup 스크립트가 담당)
const prev = new Date(now.getFullYear(), now.getMonth() - 1, 1);
const prevYearMonth = `${prev.getFullYear()}-${String(prev.getMonth() + 1).padStart(2, '0')}`;

// 이 스펙 전용 이용자/바우처 — 공유 시드(홍길동/김이음)와 분리해 다른 스펙 오염을 막는다.
const BEN_PASS = { id: 'e2e-pt-ben-pass', name: '정산갑' };
const BEN_FAIL = { id: 'e2e-pt-ben-fail', name: '정산을' };

// firebase-admin 을 playwright 로더에서 import 하면 gaxios→uuid(ESM override) 링킹이 깨지므로,
// 시드/정리는 별도 tsx 프로세스로 실행한다.
function runAdminScript(fileName: string) {
    const script = fileURLToPath(new URL(`./${fileName}`, import.meta.url));
    execFileSync('npx', ['tsx', script], { stdio: 'inherit', shell: true });
}

test.beforeAll(() => {
    runAdminScript('payment-threshold.setup.ts');
});

test.afterAll(() => {
    runAdminScript('payment-threshold.teardown.ts');
});

test('인정결제 기준 설정 저장 + 통계 표 결제율 표시', async ({ page }) => {
    await signInAs(page, 'admin');

    // ─── (1) 설정에서 인정결제 기준(80%) 추가 ───────────────────────────────
    await gotoWithRetry(page, '/admin/settings');

    const card = page.locator('.glass-card').filter({
        has: page.getByRole('heading', { name: '인정결제 기준 설정' }),
    });
    await expect(card.getByRole('heading', { name: '인정결제 기준 설정' })).toBeVisible({ timeout: 20000 });

    // 추가 폼 열기 → 기본값(적용월=당월, 단계 '인정결제 기준' 80%) 그대로 저장
    await card.getByRole('button', { name: '추가', exact: true }).click();
    await card.getByRole('button', { name: '추가', exact: true }).click(); // 폼 제출(submitLabel='추가')

    // 저장 성공 = addDoc 이 규칙에 막히지 않고 통과 → 이력 행이 표시됨
    await expect(card.getByText('현재 적용 중')).toBeVisible({ timeout: 10000 });
    await expect(card.getByText('인정결제 기준 · 80%')).toBeVisible();

    // 새로고침 후에도 남아 있으면 실제로 Firestore 에 영속(rules 통과) 된 것
    await page.reload();
    await expect(card.getByRole('heading', { name: '인정결제 기준 설정' })).toBeVisible({ timeout: 20000 });
    await expect(card.getByText('현재 적용 중')).toBeVisible({ timeout: 10000 });

    // ─── (2) 통계 → 당사자별 누적 현황 표의 기준시간·결제율 단계 ──────────────
    await gotoWithRetry(page, '/admin/analytics');
    await expect(page.getByRole('heading', { name: '활동 분석 통계' })).toBeVisible({ timeout: 20000 });

    const table = page.getByRole('table', { name: '당사자별 누적 환산시간 및 인정결제 기준 달성' });
    await expect(table).toBeVisible({ timeout: 20000 });

    // 인정결제 기준이 설정되어 있으므로 기준시간 + 단계(80%) + 추가 필요시간 컬럼이 나타난다
    await expect(table.getByRole('columnheader', { name: '기준시간' })).toBeVisible();
    await expect(table.getByRole('columnheader', { name: '인정결제 추가 필요시간' })).toBeVisible();
    await expect(table.getByRole('columnheader', { name: /80%/ })).toBeVisible();

    // 열 순서: 당사자명(0) 기준시간(1) 결제환산시간(2) 추가필요시간(3) 80%(4) 누적총금액(5)
    // 정산갑: 기준 132h, 결제 110h → 달성(✓ 105.6h), 추가 필요시간 없음 → '-'
    const rowPass = table.getByRole('row').filter({ hasText: BEN_PASS.name });
    await expect(rowPass).toContainText('132h');
    await expect(rowPass).toContainText('110h');
    await expect(rowPass).toContainText('✓ 105.6h');
    await expect(rowPass.getByRole('cell').nth(3)).toHaveText('-');

    // 정산을: 결제 100h → 미달(✗ 105.6h), 부족분 105.6−100=5.6h (기호 없이 빨강)
    const rowFail = table.getByRole('row').filter({ hasText: BEN_FAIL.name });
    await expect(rowFail).toContainText('100h');
    await expect(rowFail).toContainText('✗ 105.6h');
    await expect(rowFail.getByRole('cell').nth(3)).toHaveText('5.6h');

    // 합계 행 일관성: 110+100=210h, ₩1,900,000
    await expect(table.getByText('210h')).toBeVisible();
    await expect(table.getByText('₩1,900,000')).toBeVisible();

    await page.screenshot({ path: 'e2e/emulator/.artifacts/payment-threshold-analytics.png', fullPage: true });
});

test('기준 미저장 달도 기본 80%로 결제율 열 표시', async ({ page }) => {
    await signInAs(page, 'admin');
    await gotoWithRetry(page, '/admin/analytics');
    await expect(page.getByRole('heading', { name: '활동 분석 통계' })).toBeVisible({ timeout: 20000 });

    // 인정결제 기준을 저장하지 않은 과거 달로 전환
    await page.getByLabel('분석 기준 월 선택').fill(prevYearMonth);

    const table = page.getByRole('table', { name: '당사자별 누적 환산시간 및 인정결제 기준 달성' });
    await expect(table).toBeVisible({ timeout: 20000 });

    // 저장된 기준이 없어도 기본 80% 컬럼과 안내가 나타난다
    await expect(page.getByText('설정된 기준이 없어 기본 80% 적용')).toBeVisible();
    await expect(table.getByRole('columnheader', { name: '기준시간' })).toBeVisible();
    await expect(table.getByRole('columnheader', { name: /80%/ })).toBeVisible();

    // 정산갑: 기준 132h, 결제 110h → 기본 80%(105.6h) 달성(✓)
    const rowPass = table.getByRole('row').filter({ hasText: BEN_PASS.name });
    await expect(rowPass).toContainText('132h');
    await expect(rowPass).toContainText('✓ 105.6h');
});
