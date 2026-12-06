import { test, expect } from '@playwright/test';
import { SERVICE_NAME } from './serviceIdentity';

test.describe('랜딩 페이지', () => {
    test.beforeEach(async ({ page }) => {
        await page.goto('/');
    });

    test('히어로 영역이 정상 렌더링된다', async ({ page }) => {
        // 메인 타이틀
        await expect(page.getByRole('heading', { name: SERVICE_NAME })).toBeVisible({ timeout: 10000 });
        // 서브 타이틀
        await expect(page.getByText('사회복지기관 · 비영리단체 전용 시스템')).toBeVisible();
        // CTA 버튼 2개
        await expect(page.getByRole('button', { name: '서비스 도입 신청' })).toBeVisible();
        await expect(page.getByRole('button', { name: '직원 로그인' })).toBeVisible();
        // 요금 안내 텍스트
        await expect(page.getByText(/당사자 1인당 5,000원/)).toBeVisible();
    });

    test('3단계 시작 섹션이 표시된다', async ({ page }) => {
        const heading = page.getByText('3단계로 시작하세요');
        await expect(heading).toBeVisible({ timeout: 10000 });
        const steps = ['기관 신청', '등록 및 매칭', '활동 시작'];
        for (const step of steps) {
            await expect(page.getByRole('heading', { name: step })).toBeVisible({ timeout: 10000 });
        }
    });

    test('주요 기능 카드 6개가 표시된다', async ({ page }) => {
        const features = ['활동 계획 수립', '실시간 활동 일지', '당사자 맞춤 관리', '기관 통합 모니터링', '데이터 완벽 격리', '모바일 최적화'];
        for (const title of features) {
            await expect(page.getByRole('heading', { name: title })).toBeVisible({ timeout: 10000 });
        }
    });

    test('부가 기능 칩이 표시된다', async ({ page }) => {
        const chips = ['당사자 매칭', '캘린더 스케줄링', '모바일 일지 작성', '월간 기록지 인쇄', '엑셀 내보내기', '바우처 결제 대조', '기관 직인 출력', '결석 관리', '오프라인 캐시 지원', '다크 모드', '글꼴 크기 조절', '권한 및 데이터 격리', '안전한 자동 백업', '의견 보내기'];
        for (const label of chips) {
            await expect(page.getByText(label).first()).toBeVisible({ timeout: 10000 });
        }
    });



    test('하단 CTA 섹션이 표시된다', async ({ page }) => {
        await expect(page.getByText('지금 바로 시작하세요')).toBeVisible({ timeout: 10000 });
        await expect(page.getByRole('button', { name: '기관 사용 신청하기' })).toBeVisible();
    });

    test('푸터에 약관/개인정보 링크가 있다', async ({ page }) => {
        await expect(page.getByRole('link', { name: '이용약관' })).toBeVisible({ timeout: 10000 });
        await expect(page.getByRole('link', { name: '개인정보 처리방침' })).toBeVisible();
        await expect(page.getByText(/© 2026/)).toBeVisible();
    });

    test('기관 신청하기 CTA 클릭 시 신청 페이지로 이동한다', async ({ page }) => {
        const ctaBtn = page.getByRole('button', { name: '서비스 도입 신청' }).first();
        await ctaBtn.click();
        await expect(page).toHaveURL(/\/apply/);
    });

    test('로그인 버튼 클릭 시 로그인 페이지로 이동한다', async ({ page }) => {
        const loginBtn = page.getByRole('button', { name: '직원 로그인' });
        await loginBtn.click();
        await expect(page).toHaveURL(/login/);
    });
});
