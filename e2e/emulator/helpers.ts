import type { Page } from '@playwright/test';
import { E2E_USERS } from './constants';

type Role = keyof typeof E2E_USERS;

interface E2EWindow {
    __E2E__?: {
        signIn: (email: string, password: string) => Promise<unknown>;
        signOut: () => Promise<void>;
    };
}

/**
 * 에뮬레이터 Auth로 시드 계정 로그인.
 * Google 팝업 대신 window.__E2E__ (에뮬레이터 모드 전용, src/lib/firebase.ts) 를 통해
 * signInWithEmailAndPassword 를 호출한다 — onAuthStateChanged 이후의
 * 실제 인증 파이프라인(useUserSync, Custom Claims, AuthGuard 라우팅)을 그대로 통과한다.
 */
export async function signInAs(page: Page, role: Role): Promise<void> {
    const { email, password } = E2E_USERS[role];
    await page.goto('/login');

    // 재시도하는 두 가지 일시적 실패:
    //  - 페이지 강제 리로드로 evaluate 컨텍스트 파괴 (Vite 의존성 재최적화 등. 상시 원인이던
    //    sw-purge.js 첫 방문 리로드는 제거됨 — README '주의' 참고)
    //  - 막 기동된 Auth 에뮬레이터에 병렬 워커가 몰리며 발생하는 auth/network-request-failed
    for (let attempt = 1; ; attempt++) {
        try {
            await page.waitForFunction(
                () => Boolean((window as E2EWindow).__E2E__),
                undefined,
                { timeout: 15000 }
            );
            await page.evaluate(
                async ({ email, password }) => {
                    await (window as E2EWindow).__E2E__!.signIn(email, password);
                },
                { email, password }
            );
            break;
        } catch (err) {
            const msg = err instanceof Error ? err.message : String(err);
            const transient =
                msg.includes('Execution context was destroyed') ||
                msg.includes('auth/network-request-failed');
            if (attempt < 3 && transient) {
                // 백오프는 페이지 상태와 무관하므로 page.waitForTimeout 대신 표준 지연을 쓴다
                // (goto 실패 직후에도 안전).
                await new Promise((resolve) => setTimeout(resolve, 1000));
                continue;
            }
            throw err;
        }
    }

    // AuthGuard(requireGuest)가 역할별 대시보드로 보낼 때까지 대기
    await page.waitForURL(role === 'admin' ? /\/admin/ : /\/employee/, { timeout: 20000 });
}

/**
 * signInAs 직후 인앱 리다이렉트와 겹쳐 발생하는 goto 실패를 재시도로 흡수한다.
 * 경합 형태가 두 가지다: net::ERR_ABORTED, 그리고 로그인 후 역할 대시보드 리다이렉트가
 * 끼어드는 "is interrupted by another navigation".
 */
export async function gotoWithRetry(page: Page, path: string): Promise<void> {
    for (let i = 1; ; i++) {
        try {
            await page.goto(path);
            return;
        } catch (e) {
            if (i < 3 && /ERR_ABORTED|interrupted by another navigation/.test(String(e))) {
                await new Promise((resolve) => setTimeout(resolve, 1000));
                continue;
            }
            throw e;
        }
    }
}

/** 현재 페이지 컨텍스트에서 로그아웃 */
export async function signOut(page: Page): Promise<void> {
    await page.evaluate(async () => {
        await (window as E2EWindow).__E2E__!.signOut();
    });
}
