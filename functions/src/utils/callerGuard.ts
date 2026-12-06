/**
 * callerGuard — 파괴적 콜러블에서 "호출자가 지금도 유효한가"를 확인한다.
 *
 * onCall 은 서명된 ID 토큰만 검증하고 **폐기 여부는 보지 않는다**. 관리자를 비활성화하면
 * claims 를 비우고 refresh token 을 폐기하지만, 이미 받아 둔 ID 토큰은 만료(최대 1시간)까지
 * 살아 있다. 그리고 이 콜러블들은 권한을 claims 가 아니라 **users 문서의 role** 로 판정한다 —
 * 비활성화해도 role 은 'admin' 그대로라, 해고 직후의 관리자가 남은 토큰으로 기관 탈퇴
 * (전 직원 문서 삭제)·직원 비활성화·초대코드 재발급을 할 수 있었다.
 *
 * Firestore rules 쪽 1시간 창은 Firebase 의 알려진 한계지만(ADR-0016), 서버 함수는 여기서
 * 직접 막을 수 있다:
 *   1) users 문서 status 가 회수 상태(disabled·resigned 등)면 거부
 *   2) 토큰의 auth_time 이 계정의 tokensValidAfterTime 보다 이르면 거부 —
 *      Admin SDK `verifyIdToken(token, true)` 의 checkRevoked 와 같은 판정이다.
 */
import { HttpsError } from "firebase-functions/v2/https";
import { getAuth } from "firebase-admin/auth";
import { isRevokedStatus } from "./customClaims";

interface CallerAuth {
    uid: string;
    token: { auth_time?: number };
}

export async function assertCallerActive(
    auth: CallerAuth,
    callerData: { status?: unknown } | undefined,
): Promise<void> {
    if (isRevokedStatus(callerData?.status)) {
        throw new HttpsError("permission-denied", "비활성화된 계정은 이 작업을 할 수 없습니다.");
    }

    let validSinceMs: number;
    try {
        const user = await getAuth().getUser(auth.uid);
        if (user.disabled) {
            throw new HttpsError("permission-denied", "비활성화된 계정은 이 작업을 할 수 없습니다.");
        }
        validSinceMs = user.tokensValidAfterTime ? Date.parse(user.tokensValidAfterTime) : 0;
    } catch (err) {
        if (err instanceof HttpsError) throw err;
        // 계정 조회가 안 되면 유효성을 확인할 수 없다 — 파괴적 작업이므로 거부한다.
        throw new HttpsError("permission-denied", "계정 상태를 확인할 수 없습니다. 다시 로그인해 주세요.");
    }

    const authTimeMs = (auth.token.auth_time ?? 0) * 1000;
    if (validSinceMs && authTimeMs < validSinceMs) {
        throw new HttpsError("unauthenticated", "세션이 만료되었습니다. 다시 로그인해 주세요.");
    }
}
