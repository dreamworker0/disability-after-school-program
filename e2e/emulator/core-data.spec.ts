import { test, expect } from '@playwright/test';
import { signInAs } from './helpers';
import { BENEFICIARIES, GROUP_NAME } from './constants';

// 시드된 Firestore 데이터가 보안 규칙을 통과해 실제로 화면에 렌더되는지 검증.
// (조직 격리 쿼리 orgId/organizationId + Custom Claims 기반 rules의 통합 동작 확인)
test.describe('에뮬레이터 데이터 — 핵심 화면 렌더', () => {
    test('관리자 — 당사자 관리 화면에 시드된 이용자가 표시된다', async ({ page }) => {
        await signInAs(page, 'admin');
        await page.goto('/admin/beneficiaries');
        await expect(page.getByRole('heading', { name: /당사자\(이용자\) 관리/ })).toBeVisible({ timeout: 15000 });
        for (const ben of BENEFICIARIES) {
            await expect(page.getByText(ben.name).first()).toBeVisible({ timeout: 15000 });
        }
    });

    test('지원사 — 오늘 화면에 배정된 반과 이용자가 표시된다', async ({ page }) => {
        await signInAs(page, 'employee');
        await page.goto('/employee/today');
        // classMatchings(staffId=지원사) → 반/이용자 목록 렌더
        await expect(page.getByText(GROUP_NAME).first()).toBeVisible({ timeout: 15000 });
        await expect(page.getByText(BENEFICIARIES[0].name).first()).toBeVisible({ timeout: 15000 });
    });
});
