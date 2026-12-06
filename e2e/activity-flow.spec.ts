import { test, expect } from '@playwright/test';
import { SERVICE_NAME } from './serviceIdentity';

test.describe('장애청소년 방과후 교실 기록관리 시스템 핵심 워크플로우 E2E', () => {
    test('랜딩 페이지가 정상 로드되고 인증 과정을 안내한다', async ({ page }) => {
        // 1. 랜딩 페이지 접속
        await page.goto('/');

        // 2. 페이지 타이틀 확인
        await expect(page).toHaveTitle(SERVICE_NAME);

        // 3. 로딩 인디케이터나 메인 컨텐츠가 뜨는지 확인
        // (로그인 페이지가 나타날 경우를 위한 대기)
        const loginButton = page.locator('button', { hasText: /구글/ }).or(page.locator('button', { hasText: /로그인/ }));
        await expect(loginButton).toBeVisible({ timeout: 15000 });
    });

    // 참고: "활동 기록 작성 → status: completed" 핵심 로직은 통합 테스트로 커버된다.
    //   src/__tests__/hooks/useActivityRecordModal.test.ts
    // 아래 브라우저 레벨 E2E 는 앱에 에뮬레이터 연결(VITE_USE_EMULATOR) + Auth 세션 주입
    // 인프라가 갖춰지면 활성화한다.
    test.fixme('인증 후 대상자 할당 및 활동 기록 작성 (Emulator Auth 필요)', async ({ page }) => {
        // [TODO] 1. 인증된 상태(Cookie/Token 설정 등)로 캘린더 페이지 진입
        await page.goto('/calendar');
        await expect(page.locator('text=활동 캘린더')).toBeVisible();

        // [TODO] 2. 캘린더에서 빈 날짜 셀을 클릭하여 모달 오픈
        // await page.locator('[data-testid="date-cell"]').first().click();
        
        // [TODO] 3. 대상자(Client) 선택 후 [진행 프로그램] 입력
        
        // [TODO] 4. 스택 방식의 일지 기록 작성 (특이사항 기입 및 저장)
        
        // [TODO] 5. 데이터가 `status: completed` 로 정상 업데이트되었는지 리포트 화면에서 검증
    });
});
