import { test, expect } from '@playwright/test';
import { signInAs } from './helpers';
import type { Page } from '@playwright/test';
import { E2E_PROJECT_ID, E2E_USERS, GROUP_NAME } from './constants';

// 퇴사 처리 시 담당 반 재배정(인수인계) 모달 E2E.
// 시드: employee(박지원)가 당월 A반 담당(classMatchings.staffId). admin(김관리)이 퇴사 처리하면
// 그 직원이 담당이던 반을 재배정하는 모달이 떠야 한다.
//
// 퇴사 저장은 disableUser(계정 차단) callable 이 **먼저 성공해야** 진행된다(PR #60 — 실패하면 저장하지 않아
// '화면은 퇴사인데 계정은 살아 있는' 상태를 막는다). 이 E2E 는 Auth·Firestore 에뮬레이터만 띄우므로
// Functions 에뮬레이터(5001)로 가는 호출을 가로채 응답을 정해 준다. disableUser 자체의 동작은
// functions 의 disableUser.emulator.test.ts·disableUserPrivilegeGuard.test.ts 가 검증한다.
const DISABLE_USER_URL = `http://127.0.0.1:5001/${E2E_PROJECT_ID}/asia-northeast3/disableUser`;

/** disableUser 호출을 가로챈다. 받은 요청 data 를 모아 돌려준다. */
async function stubDisableUser(page: Page, outcome: 'success' | 'failure'): Promise<unknown[]> {
    const calls: unknown[] = [];
    const cors = {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Headers': '*',
        'Access-Control-Allow-Methods': 'POST, OPTIONS',
    };
    await page.route(DISABLE_USER_URL, async (route) => {
        if (route.request().method() === 'OPTIONS') {
            await route.fulfill({ status: 204, headers: cors });
            return;
        }
        calls.push(route.request().postDataJSON()?.data);
        if (outcome === 'success') {
            await route.fulfill({ status: 200, headers: cors, json: { result: { success: true } } });
        } else {
            await route.fulfill({ status: 500, headers: cors, json: { error: { status: 'INTERNAL', message: 'internal' } } });
        }
    });
    return calls;
}

/** admin 으로 직원 관리 화면에 들어가 박지원의 재직 상태를 '퇴사'로 바꿔 저장한다. */
async function resignEmployee(page: Page) {
    await signInAs(page, 'admin');
    // 로그인 직후 인앱 리다이렉트와 겹치면 goto가 ERR_ABORTED 날 수 있어 일시적 실패만 재시도
    for (let attempt = 1; ; attempt++) {
        try {
            await page.goto('/admin/employees');
            break;
        } catch (err) {
            if (attempt < 3 && String(err).includes('ERR_ABORTED')) {
                await page.waitForTimeout(1000);
                continue;
            }
            throw err;
        }
    }
    await expect(page.getByRole('heading', { name: '직원 관리' })).toBeVisible({ timeout: 15000 });

    const empName = E2E_USERS.employee.name; // 박지원

    // 1. 직원 선택 → 상세 패널
    await page.getByRole('button', { name: `${empName} 선택` }).click();
    await expect(page.getByRole('heading', { name: '직원 상세 정보' })).toBeVisible({ timeout: 15000 });

    // 2. 정보 수정 진입 → 재직 상태를 '퇴사'로 변경
    await page.getByTitle('정보 수정').click();
    const statusSelect = page.locator('select').filter({ has: page.locator('option[value="resigned"]') });
    await statusSelect.selectOption('resigned');

    // 3. 저장
    await page.getByRole('button', { name: '저장', exact: true }).click();
}

// 두 테스트가 같은 시드 직원(박지원)의 상태를 다루므로 순서대로 실행한다 — 실패 케이스(상태 미변경)가 먼저.
test.describe.configure({ mode: 'serial' });

test.describe('퇴사 처리 — 담당 반 재배정 모달', () => {
    test('계정 차단(disableUser)이 실패하면 퇴사를 저장하지 않고 실패를 알린다', async ({ page }) => {
        const calls = await stubDisableUser(page, 'failure');
        await resignEmployee(page);

        await expect(page.getByText('계정 차단에 실패해 퇴사·비활성 처리를 저장하지 않았습니다', { exact: false }))
            .toBeVisible({ timeout: 15000 });
        expect(calls).toEqual([{ uid: E2E_USERS.employee.uid }]);
        // 퇴사가 확정되지 않았으므로 재배정 모달도 뜨지 않는다
        await expect(page.getByRole('dialog', { name: '담당 반 재배정' })).toBeHidden();
    });

    test('퇴사 저장 시 담당 반 재배정 모달이 뜨고, 후임을 지정해 저장한다', async ({ page }) => {
        const calls = await stubDisableUser(page, 'success');
        await resignEmployee(page);
        const empName = E2E_USERS.employee.name; // 박지원
        const adminName = E2E_USERS.admin.name;   // 김관리

        // 4. 재배정 모달 등장 + 담당이던 A반과 퇴사자명 표시
        const modal = page.getByRole('dialog', { name: '담당 반 재배정' });
        await expect(modal).toBeVisible({ timeout: 15000 });
        // 상태 저장보다 계정 차단이 먼저 — 퇴사 대상 uid 로 disableUser 를 정확히 1번 호출했다
        expect(calls).toEqual([{ uid: E2E_USERS.employee.uid }]);
        await expect(modal.getByText(empName)).toBeVisible();
        await expect(modal.getByText(GROUP_NAME)).toBeVisible();

        // 5. 후임으로 admin(김관리) 지정
        await modal.getByRole('button', { name: '담당인력 추가' }).click();
        await modal.getByRole('button', { name: adminName }).click();
        await expect(modal.getByText(adminName)).toBeVisible();

        // 6. 재배정 저장 → 성공 토스트 + 모달 닫힘
        await modal.getByRole('button', { name: '재배정 저장' }).click();
        await expect(page.getByText('담당 반이 재배정되었습니다.')).toBeVisible({ timeout: 15000 });
        await expect(modal).toBeHidden({ timeout: 15000 });
    });
});
