/**
 * regenerateInviteCode — 기관 초대코드 재발급 (onCall)
 *
 * ## 왜 서버로 옮겼나
 * 초대코드는 **"이 값을 아는 사람은 누구나 이 기관의 멤버가 된다"는 단일 자격증명**이다
 * (`joinOrganization`). 예전에는 기관 admin 이 클라이언트에서 `updateDoc` 으로 직접
 * 값을 써서 재발급했다 — 그러면 admin 이 **값을 임의로 정할 수 있다**는 뜻이고,
 * `joinOrganization` 의 조회가 `where inviteCode == code, status == approved, limit(1)` 이라
 * **같은 코드를 가진 기관이 둘이면 어느 쪽이 잡힐지 보장이 없다**.
 *
 * 즉 공격자(다른 기관의 admin)가 피해 기관의 코드와 똑같은 값으로 자기 기관을 덮어쓰면,
 * 그 코드로 가입하려는 피해 기관 직원이 공격자 기관으로 들어간다. 그 직원이 이후 등록하는
 * 이용자 민감정보(장애유형·복약·특이사항)와 활동기록이 공격자 테넌트에 쌓이고, 피해 기관에는
 * "직원 가입이 왜 안 되지"로만 보인다 — 조용한 교차 기관 유출이다.
 *
 * 그래서 `firestore.rules` 는 admin 의 `inviteCode` 쓰기를 차단하고(organizations allow
 * update), 재발급은 이 함수만 한다. 값은 **클라이언트가 못 정한다.**
 *
 * ## 값의 성질
 * - `crypto.randomInt`(CSPRNG)로 만든다. `Math.random()` 은 예측 가능해 쓰지 않는다.
 * - 혼동 문자(O/0, I/1)를 뺀 32자 알파벳 — 코드는 사람이 카톡·구두로 전달한다.
 * - **길이 6 고정** — `joinOrganization` 이 `code.length !== 6` 을 거부한다. 여기서 길이를
 *   늘리려면 그쪽 검증과 기존 코드 마이그레이션을 함께 손봐야 한다.
 * - 발급 전 **중복 확인을 트랜잭션 안에서** 한다. 밖에서 확인하면 동시 재발급이 같은 코드를
 *   통과시킬 수 있고, 그건 위 스쿼팅과 같은 결과(오배정)를 공격자 없이 만든다.
 */
import { onCall, HttpsError } from "firebase-functions/v2/https";
import { getFirestore } from "firebase-admin/firestore";
import { checkRateLimitByUid } from "../utils/rateLimit";
import { getRateLimits } from "../utils/constants";
import { log } from "../utils/helpers";
import { assertCallerActive } from "../utils/callerGuard";
import { allocateInviteCode, inviteCodeFields } from "../utils/inviteCode";

/**
 * 선택 입력 orgId 검증 — 주간활동 앱은 zod(docId) 로 하지만 이 앱 functions 에는 zod 가 없어 직접 검사한다.
 * Firestore 문서 ID 로 쓰이므로 '/' 와 과도한 길이를 막는다.
 */
function parseOrgIdInput(data: unknown): string | undefined {
    const raw = (data as { orgId?: unknown } | null | undefined)?.orgId;
    if (raw === undefined || raw === null || raw === "") return undefined;
    if (typeof raw !== "string" || raw.length > 128 || raw.includes("/")) {
        throw new HttpsError("invalid-argument", "orgId 가 올바르지 않습니다.");
    }
    return raw;
}

export const regenerateInviteCode = onCall(
    {
        region: "asia-northeast3",
        enforceAppCheck: true,
    },
    async (request) => {
        if (!request.auth) {
            throw new HttpsError("unauthenticated", "로그인이 필요합니다.");
        }

        const rl = await getRateLimits("regenerateInviteCode");
        await checkRateLimitByUid("regenerateInviteCode", request.auth.uid, rl.max, rl.windowSec);

        const db = getFirestore();

        try {
            // 호출자 권한은 **문서**에서 읽는다 — claims 는 트리거로 동기화되므로 어긋난
            // 순간이 있을 수 있고, 다른 관리 함수(disableUser 등)와 같은 기준을 쓴다.
            const callerDoc = await db.collection("users").doc(request.auth.uid).get();
            const caller = callerDoc.data();
            if (!callerDoc.exists || !caller) {
                throw new HttpsError("permission-denied", "사용자 정보를 찾을 수 없습니다.");
            }

            const callerRole = caller.role;
            if (callerRole !== "admin" && callerRole !== "superAdmin") {
                throw new HttpsError("permission-denied", "기관 관리자만 초대코드를 재발급할 수 있습니다.");
            }
            // 비활성화된 관리자의 남은 ID 토큰(최대 1시간)으로는 못 한다 — utils/callerGuard.ts
            await assertCallerActive(request.auth, caller);

            // listOrgMembers 와 같은 규칙 — 선택 입력이고, 없으면 호출자 기관이다.
            const requestedOrgId = parseOrgIdInput(request.data);
            const targetOrgId = requestedOrgId || caller.organizationId;

            if (typeof targetOrgId !== "string" || !targetOrgId) {
                throw new HttpsError("failed-precondition", "소속 기관 정보가 없습니다.");
            }
            // 기관 격리: admin 은 자기 기관만. superAdmin 은 심사·지원 목적으로 타 기관도 허용.
            if (callerRole !== "superAdmin" && targetOrgId !== caller.organizationId) {
                throw new HttpsError("permission-denied", "다른 기관의 초대코드를 재발급할 수 없습니다.");
            }

            const orgRef = db.collection("organizations").doc(targetOrgId);

            // 존재 확인은 트랜잭션 밖에서 — 안에서 throw 하면 SDK 가 감싸면서 "기관 없음"이
            // 일반 오류로 뭉개진다. 그 사이 기관이 지워지는 경합은 아래 tx.update 가 잡는다.
            const orgSnap = await orgRef.get();
            if (!orgSnap.exists) {
                throw new HttpsError("not-found", "기관을 찾을 수 없습니다.");
            }

            // 코드 확보와 쓰기를 한 트랜잭션에 묶어 동시 발급까지 직렬화한다
            // (중복 확인이 트랜잭션 밖이면 동시 발급이 같은 코드를 통과시킨다 —
            //  utils/inviteCode.ts 의 allocateInviteCode 주석 참고).
            const issued = await db.runTransaction(async (tx) => {
                const candidate = await allocateInviteCode(
                    tx,
                    db.collection("organizations"),
                    targetOrgId,
                );
                // 코드와 발급 시각은 항상 함께 쓴다 — 코드만 갱신되고 시각이 옛 값으로 남으면
                // 화면이 "오래된 코드"라고 잘못 알려 준다(inviteCodeFields 주석).
                const fields = inviteCodeFields(candidate);
                tx.update(orgRef, fields);
                return fields;
            });

            log("INFO", "regenerateInviteCode", "초대코드 재발급 완료", {
                orgId: targetOrgId,
                callerUid: request.auth.uid,
            });
            return {
                inviteCode: issued.inviteCode,
                inviteCodeIssuedAtMs: issued.inviteCodeIssuedAt.toMillis(),
            };
        } catch (err: unknown) {
            if (err instanceof HttpsError) throw err;
            console.error("초대코드 재발급 실패:", (err as Error).message);
            throw new HttpsError("internal", "초대코드 재발급 처리 중 오류가 발생했습니다.");
        }
    },
);
