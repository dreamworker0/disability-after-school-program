import { test, expect } from '@playwright/test';
import { signInAs } from './helpers';
import { E2E_USERS } from './constants';

// firestore.rules 의 읽기 인가를 실제 에뮬레이터로 검증한다(보안 점검 후속 Phase 1).
// users 컬렉션: 본인 + 같은 기관 admin + superAdmin 만 읽기 가능 — employee 는 본인 문서만.

interface E2EWindow {
    __E2E__?: {
        readDoc: (path: string) => Promise<{ ok: boolean; exists?: boolean; code?: string }>;
    };
}

function readDoc(page: import('@playwright/test').Page, path: string) {
    return page.evaluate(
        (p) => (window as E2EWindow).__E2E__!.readDoc(p),
        path
    );
}

test.describe('읽기 인가 — users 컬렉션 (Phase 1)', () => {
    test('employee는 본인 users 문서만 읽고 동료 문서는 거부된다', async ({ page }) => {
        await signInAs(page, 'employee');

        const own = await readDoc(page, `users/${E2E_USERS.employee.uid}`);
        expect(own.ok, '본인 users 문서는 읽을 수 있어야 한다').toBe(true);

        const other = await readDoc(page, `users/${E2E_USERS.admin.uid}`);
        expect(other.ok, '동료(admin) users 문서 읽기는 거부되어야 한다').toBe(false);
        expect(other.code).toContain('permission-denied');
    });

    test('admin은 같은 기관 멤버(employee) users 문서를 읽을 수 있다', async ({ page }) => {
        await signInAs(page, 'admin');

        const member = await readDoc(page, `users/${E2E_USERS.employee.uid}`);
        expect(member.ok, 'admin은 기관 멤버 문서를 읽을 수 있어야 한다').toBe(true);
    });

    test('employee 오늘 대시보드가 멤버 조회 없이도 오류 없이 렌더된다', async ({ page }) => {
        // users 전체 조회를 건너뛰는 수정(useTodayDashboard) 이후에도 화면이 깨지지 않아야 한다.
        await signInAs(page, 'employee');
        await expect(page).toHaveURL(/\/employee/);
        // 권한 거부로 인한 전역 에러 토스트가 뜨지 않아야 한다.
        await expect(page.getByText('오류가 발생했습니다.')).toHaveCount(0);
    });
});
