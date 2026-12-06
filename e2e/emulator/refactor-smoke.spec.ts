/**
 * 2026-07-02 리팩토링 스윕 런타임 스모크 — 에뮬레이터.
 *
 *  (1) superAdmin 서비스 대시보드가 마운트 후 재조회 루프에 빠지지 않는지
 *      (수정 전: loadAllStats deps에 렌더마다 새 객체가 들어가 fetch→setState→재렌더 무한 반복.
 *       에뮬레이터에서는 캐시 문서가 없어 매 반복마다 '[Dashboard] 캐시 문서가 없습니다' 로그가
 *       찍히므로, 이 로그 횟수가 안정화 후 더 늘지 않는 것으로 루프 소멸을 판정한다.)
 *  (2) 통계분석 탭이 델타 캐시 경로(getActivityRecordsByMonth)로 전환된 뒤에도
 *      활동시간 합계를 정확히 집계하는지 (전용 시드 2건 × 2h = 4h)
 *  (3) 활동기록 달력에서 셀 클릭 → 이용자 선택 팝오버 → 기록 모달까지
 *      (useCallback으로 참조 고정한 handleCellClick/openModal 경로) 동작하는지
 *
 * 전용 시드(superadmin 계정·스모크갑 이용자·활동기록 2건)는 beforeAll/afterAll에서
 * 별도 tsx 프로세스로 만들고 정리한다 — 공유 시드(홍길동/김이음) 오염 없음.
 */
import { test, expect } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { gotoWithRetry, signInAs } from './helpers';

const SMOKE_SUPERADMIN = { email: 'superadmin@e2e.test', password: 'e2e-Super!234' };

const now = new Date();
const yearMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;

/**
 * 당월 10일 이후 첫 평일 (yyyy-MM-dd).
 * 활동기록 달력은 주말 제외 설정이면 토·일 셀을 아예 그리지 않으므로, 10일 고정이면 10일이
 * 주말인 달에 셀을 못 찾아 실패한다(2026-10-10 토요일). 전용 시드 기록(5·6일)과도 겹치지 않는다.
 */
function firstWeekdayFrom10th(): string {
    const d = new Date(now.getFullYear(), now.getMonth(), 10);
    while (d.getDay() === 0 || d.getDay() === 6) d.setDate(d.getDate() + 1);
    return `${yearMonth}-${String(d.getDate()).padStart(2, '0')}`;
}

interface E2EWindow {
    __E2E__?: { signIn: (email: string, password: string) => Promise<unknown> };
}

// firebase-admin 을 playwright 로더에서 import 하면 gaxios→uuid(ESM override) 링킹이 깨지므로,
// 시드/정리는 별도 tsx 프로세스로 실행한다.
function runAdminScript(fileName: string) {
    const script = fileURLToPath(new URL(`./${fileName}`, import.meta.url));
    execFileSync('npx', ['tsx', script], { stdio: 'inherit', shell: true });
}

test.beforeAll(() => {
    runAdminScript('refactor-smoke.setup.ts');
});

test.afterAll(() => {
    runAdminScript('refactor-smoke.teardown.ts');
});

test('superAdmin 서비스 대시보드가 재조회 루프 없이 1회 로드로 안정화된다', async ({ page }) => {
    // 대시보드 훅의 '캐시 문서 없음' 안내 로그 횟수 = loadAllStats 실행 횟수 프록시
    let seedAttempts = 0;
    page.on('console', (msg) => {
        if (msg.text().includes('캐시 문서가 없습니다')) seedAttempts++;
    });

    // signInAs 는 admin/employee 전용이라 superAdmin 은 같은 __E2E__ 경로로 직접 로그인한다
    await page.goto('/login');
    await page.waitForFunction(() => Boolean((window as E2EWindow).__E2E__), undefined, { timeout: 15000 });
    for (let attempt = 1; ; attempt++) {
        try {
            await page.evaluate(async (creds) => {
                await (window as E2EWindow).__E2E__!.signIn(creds.email, creds.password);
            }, SMOKE_SUPERADMIN);
            break;
        } catch (err) {
            const msg = err instanceof Error ? err.message : String(err);
            const transient = msg.includes('Execution context was destroyed') || msg.includes('auth/network-request-failed');
            if (attempt < 3 && transient) { await page.waitForTimeout(1000); continue; }
            throw err;
        }
    }
    await page.waitForURL(/\/super-admin/, { timeout: 20000 });

    await expect(page.getByRole('heading', { name: '서비스 운영 대시보드' })).toBeVisible({ timeout: 20000 });

    // 초기 로드(+StrictMode 이중 마운트)가 끝나길 기다린 뒤 횟수를 고정하고,
    // 6초를 더 기다려도 늘지 않아야 한다 (수정 전 루프에서는 수 초에 수십 회씩 증가).
    await page.waitForTimeout(4000);
    const settled = seedAttempts;
    expect(settled).toBeGreaterThanOrEqual(1);
    expect(settled).toBeLessThanOrEqual(4);
    await page.waitForTimeout(6000);
    expect(seedAttempts).toBe(settled);
});

test('통계분석 탭이 델타 캐시 경로로 월 활동시간을 집계한다 (2건×2h=4h)', async ({ page }) => {
    await signInAs(page, 'admin');
    await gotoWithRetry(page, '/admin/analytics');

    await expect(page.getByText('총 기록된 활동 시간')).toBeVisible({ timeout: 20000 });
    // 전용 시드: 스모크갑 10:00~12:00 × 2일 = 4h (다른 스펙은 활동기록을 만들지 않는다)
    await expect(page.getByText('4h', { exact: true })).toBeVisible({ timeout: 20000 });
});

test('활동기록 달력: 셀 클릭 → 이용자 선택 팝오버 → 기록 모달이 열린다', async ({ page }) => {
    await signInAs(page, 'admin');
    await gotoWithRetry(page, '/admin/activity-records');

    // 시드 기록이 없는 빈 평일 셀(당월 10일 이후 첫 평일)을 클릭해 팝오버를 연다
    const cell = page.getByLabel(`${firstWeekdayFrom10th()} 활동 기록 추가`);
    await expect(cell).toBeVisible({ timeout: 20000 });
    await cell.click();

    await expect(page.getByText('이용자 선택')).toBeVisible({ timeout: 10000 });

    // 반편성된 공유 시드 이용자(홍길동)로 기록 모달 진입
    await page.getByRole('button', { name: /홍길동/ }).first().click();
    await expect(page.getByText('활동 기록 정보')).toBeVisible({ timeout: 10000 });
});
