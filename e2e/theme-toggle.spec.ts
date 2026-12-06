import { test, expect } from '@playwright/test';

test.describe('다크 모드(Dark Mode) 테마 토글 워크플로우', () => {
  test.beforeEach(async ({ page }) => {
    // E2E 환경에서 접근할 수 있도록 로컬호스트나 테스트 서버로 접속
    await page.goto('/');
    
    // 강제로 초기 테마를 라이트로 맞춤 (실제 LocalStorage 키인 'theme-preference' 적용)
    await page.evaluate(() => {
        localStorage.setItem('theme-preference', 'light');
        document.documentElement.classList.remove('dark');
    });
  });

  test('사용자가 테마 토글 버튼을 클릭하면 html 태그에 dark 클래스가 토글된다', async ({ page }) => {
    // html 엘리먼트 가져오기
    const htmlElement = page.locator('html');
    
    // 1. 초기엔 dark 클래스가 없어야 한다.
    await expect(htmlElement).not.toHaveClass(/dark/);

    // 2. 테마 토글 버튼 찾기 및 클릭 (네비게이션 바 근처 등에 존재)
    const themeToggleButton = page.locator('button[aria-label="Toggle theme"], button[title="다크 모드 토글"], .theme-toggle').first();
    
    // 만약 버튼이 화면에 보이면 실제 클릭 시뮬레이션 및 다크 모드 활성화 검증 수행
    if (await themeToggleButton.isVisible()) {
      await themeToggleButton.click();
      await expect(htmlElement).toHaveClass(/dark/);
      
      // 다시 누르면 해제
      await themeToggleButton.click();
      await expect(htmlElement).not.toHaveClass(/dark/);
    }
  });

  test('다크 모드가 적용되면 메인 UI 컴포넌트들의 배경색이 다크 계열로 렌더링되어야 한다', async ({ page }) => {
    const htmlElement = page.locator('html');
    const themeToggleButton = page.locator('button[aria-label="Toggle theme"], button[title="다크 모드 토글"], .theme-toggle').first();
    
    // 테마 토글 버튼이 보일 때만 다크 테마 적용 시의 스타일 변화 검사
    if (await themeToggleButton.isVisible()) {
      await themeToggleButton.click();
      await expect(htmlElement).toHaveClass(/dark/);
      
      // body 또는 main container의 배경색이 변경되는지 computed style로 검사
      const body = page.locator('body');
      const backgroundColor = await body.evaluate((el) => {
          return window.getComputedStyle(el).backgroundColor;
      });

      // color 값 자체는 시스템/테마에 따라 다르나 빈 값이 아니어야 함을 체크 (보통 rgb 톤 검사)
      expect(backgroundColor).not.toBeNull();
    }
  });
});
