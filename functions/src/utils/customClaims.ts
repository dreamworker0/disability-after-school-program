/**
 * customClaims — users/{uid} 문서를 Auth Custom Claims 의 정본으로 삼아 동기화한다.
 *
 * Claims(`role`/`orgId`)는 firestore.rules 가 get() 없이 권한을 판정하는 근거다
 * (`isOrgMember`/`isOrgAdmin`/`isSuperAdmin`). 그래서 claims 가 문서와 어긋나면
 * 화면은 뜨는데 데이터만 전부 permission-denied 로 막히는, 원인을 찾기 어려운
 * 장애가 된다.
 *
 * **문서 before/after 비교로 스킵하면 안 된다.** 문서는 그대로인데 claims 만
 * 어긋난 상태 — 애초에 설정된 적 없음, 외부 스크립트가 초기화함, 이전 쓰기가
 * 실패함 — 를 영구히 방치하기 때문이다. 실제 Auth 계정의 claims 를 읽어
 * 대조하므로, users 문서에 어떤 쓰기가 일어나든 그때 어긋남이 복구된다.
 */
import { getAuth } from "firebase-admin/auth";

/** 동기화 대상이 되는 users 문서의 최소 형상 */
export interface UserDocClaimsSource {
    role?: unknown;
    organizationId?: unknown;
    status?: unknown;
}

/**
 * 접근이 회수된 재직 상태 — claims 를 갖지 않는다.
 * 'on_leave'(휴직)는 로그인·조회가 열려 있는 상태라 포함하지 않는다.
 */
const REVOKED_STATUSES = new Set(["disabled", "resigned"]);

/**
 * 이 상태의 사용자는 접근이 회수돼 있어야 한다 —
 * claims 초기화(이 모듈) + refresh token 폐기 + Auth 계정 disable(authRevocation).
 */
export function isRevokedStatus(status: unknown): boolean {
    return typeof status === "string" && REVOKED_STATUSES.has(status);
}

/**
 * Claims 로 쓰는 값.
 * setCustomUserClaims 와 키 비교에 그대로 넘기므로 인덱스 시그니처를 둔다.
 */
export type ManagedClaims = {
    role: string;
    orgId: string | null;
    [key: string]: unknown;
};

export type SyncClaimsResult =
    /** 어긋나 있어 새로 썼다 */
    | "updated"
    /** 이미 일치해 쓰지 않았다 */
    | "in-sync"
    /** 문서가 삭제돼 claims 를 비웠다 */
    | "cleared"
    /** Auth 계정이 없어 할 수 있는 일이 없다 */
    | "no-auth-user";

/** 일시적 장애로 보이는(재시도할 가치가 있는) Auth 에러인지 */
function isTransientAuthError(err: unknown): boolean {
    const code = (err as { code?: string })?.code ?? "";
    return (
        code === "auth/internal-error" ||
        code === "auth/network-request-failed" ||
        code === "auth/too-many-requests"
    );
}

const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * users 문서에서 목표 claims 를 도출한다. 문서가 없으면 빈 claims(초기화).
 *
 * **비활성·퇴사 상태도 빈 claims 다.** 이게 없으면 회수가 스스로 되돌아온다:
 * disableUser 는 claims 를 비운 직후 같은 문서에 status:'disabled' 를 쓰는데, 그 쓰기가
 * 이 트리거를 깨우고, 문서의 role/organizationId 는 그대로이므로 방금 비운 claims 가
 * 그대로 복원됐다. Auth 계정 disable 이 남아 실제 접근은 막혔지만, 회수 3중(claims·
 * refresh token·계정) 중 2중이 즉시 무효화되는 구조였다.
 */
export function desiredClaims(doc: UserDocClaimsSource | null | undefined): ManagedClaims | Record<string, never> {
    if (!doc) return {};
    if (isRevokedStatus(doc.status)) return {};
    return {
        role: typeof doc.role === "string" && doc.role ? doc.role : "employee",
        orgId: typeof doc.organizationId === "string" && doc.organizationId ? doc.organizationId : null,
    };
}

/**
 * 현재 claims 가 목표와 같은지 — 키 구성까지 본다.
 *
 * setCustomUserClaims 는 전체를 교체하므로, 목표에 없는 키가 남아 있다면
 * "일치"가 아니다(써서 걷어내야 한다). 기존 동작(전체 교체)을 유지한다.
 */
function claimsMatch(current: Record<string, unknown>, target: Record<string, unknown>): boolean {
    const currentKeys = Object.keys(current);
    const targetKeys = Object.keys(target);
    if (currentKeys.length !== targetKeys.length) return false;
    return targetKeys.every((key) => current[key] === target[key]);
}

/**
 * 실제 Auth claims 를 읽어 목표와 대조하고, 다를 때만 쓴다.
 *
 * @param uid    대상 사용자
 * @param after  users/{uid} 문서의 변경 후 내용. 삭제됐으면 null → claims 초기화.
 */
export async function syncCustomClaims(
    uid: string,
    after: UserDocClaimsSource | null | undefined,
    opts: { maxAttempts?: number } = {}
): Promise<SyncClaimsResult> {
    const maxAttempts = opts.maxAttempts ?? 3;
    const auth = getAuth();
    const target = desiredClaims(after);

    let lastErr: unknown;
    for (let attempt = 0; attempt < maxAttempts; attempt++) {
        try {
            // 문서가 아니라 **계정의 현재 claims** 가 판단 근거다.
            const user = await auth.getUser(uid);
            const current = (user.customClaims ?? {}) as Record<string, unknown>;

            if (claimsMatch(current, target)) return "in-sync";

            await auth.setCustomUserClaims(uid, target);
            return after ? "updated" : "cleared";
        } catch (err: unknown) {
            // Auth 계정이 없으면(문서만 있는 고아 문서, 계정 삭제 등) 할 수 있는 일이 없다.
            // 재시도해도 결과가 같으므로 즉시 끝낸다.
            if ((err as { code?: string })?.code === "auth/user-not-found") return "no-auth-user";

            lastErr = err;
            if (!isTransientAuthError(err) || attempt === maxAttempts - 1) throw err;

            // 일시적 장애는 짧게 백오프하고 다시 시도한다. 여기서 포기하면 claims 가
            // 어긋난 채로 남고, 트리거는 재시도하지 않는다(cloud-functions.md §4).
            await delay(200 * 2 ** attempt);
        }
    }

    throw lastErr;
}
