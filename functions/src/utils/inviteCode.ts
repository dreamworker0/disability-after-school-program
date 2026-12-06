/**
 * inviteCode — 기관 초대코드 생성·할당 (발급 경로 전체의 단일 구현)
 *
 * ## 왜 한 곳에 모았나
 * 초대코드는 **"이 값을 아는 사람은 누구나 그 기관의 멤버가 된다"는 단일 자격증명**이다
 * (`api/joinOrganization.ts`). 그런데 발급 지점이 세 곳(자동 승인 트리거 · superAdmin 수동
 * 승인 · 재발급)으로 흩어져 있었고, 그중 둘이 `Math.random().toString(36)` 을 썼다.
 *
 * `Math.random()` 은 암호학적으로 안전하지 않다. V8 은 xorshift128+ 를 쓰고 출력 몇 개만
 * 관측하면 내부 상태를 복원해 **이후·이전 출력을 예측**할 수 있다. Cloud Functions 인스턴스는
 * 재사용되므로(concurrency), 공격자가 자기 신청 몇 건으로 같은 인스턴스의 출력을 관측하면
 * 그 인스턴스가 **다른 기관에 발급하는 코드를 예측**할 수 있다. 코드 하나면 그 기관의 이용자
 * 민감정보(장애유형·복약·특이사항) 전체를 읽을 수 있으므로 예측 가능성이 곧 유출이다.
 *
 * 또 **중복 검사가 없었다.** 같은 코드가 두 기관에 발급되면 `joinOrganization` 의
 * `where inviteCode == code, status == approved, limit(1)` 이 어느 기관을 돌려줄지 보장하지
 * 않아, 공격자 없이도 직원이 남의 기관으로 가입한다(초대코드 스쿼팅과 같은 결과).
 *
 * ## 값의 성질
 * - `crypto.randomInt`(CSPRNG). 편향 없는 균등 추출이라 `% alphabet.length` 를 쓰지 않는다.
 * - 혼동 문자(O/0, I/1)를 뺀 32자 알파벳 — 코드는 사람이 받아 적고 구두로 전달한다.
 *   (기존에 발급된 base36 코드에는 O·I·0·1 이 섞여 있을 수 있다. 계속 유효하며, 이 알파벳은
 *    앞으로 **새로 만드는** 코드에만 적용된다.)
 * - **길이 6 고정** — `joinOrganization` 이 `code.length !== 6` 을 거부한다. 늘리려면 그쪽
 *   검증을 함께 손봐야 한다(기존 코드는 6자라 마이그레이션 없이 공존 가능).
 */
import { randomInt } from "node:crypto";
import { Timestamp } from "firebase-admin/firestore";
import type {
    CollectionReference,
    Transaction,
} from "firebase-admin/firestore";

/** 혼동 문자(O/0, I/1) 제외 — 코드는 사람이 받아 적고 구두로 전달한다. */
export const INVITE_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
/** joinOrganization 이 정확히 6자만 받는다. 바꾸려면 그쪽도 함께. */
export const INVITE_CODE_LENGTH = 6;
/** 중복이 나오면 다시 뽑는다. 32^6 ≈ 10.7억이라 실제로는 1회에 끝난다. */
const MAX_ALLOCATION_ATTEMPTS = 5;

/**
 * CSPRNG 로 초대코드 후보 1개를 만든다. **중복 검사는 하지 않는다** —
 * 발급에는 반드시 `allocateInviteCode` 를 쓸 것.
 */
export function generateInviteCodeCandidate(): string {
    let code = "";
    for (let i = 0; i < INVITE_CODE_LENGTH; i++) {
        code += INVITE_CODE_ALPHABET[randomInt(INVITE_CODE_ALPHABET.length)];
    }
    return code;
}

/**
 * 트랜잭션 안에서 **아무 기관도 쓰지 않는** 초대코드를 확보한다.
 *
 * 중복 확인을 트랜잭션 안에서 하는 것이 핵심이다 — 밖에서 확인하면 동시 발급(자동 승인
 * 트리거와 수동 승인이 겹치는 경우 등)이 같은 코드를 통과시켜, 공격자 없이도 직원이
 * 남의 기관으로 가입하는 오배정을 만든다.
 *
 * 읽기만 하므로 트랜잭션의 "쓰기 전에 모든 읽기" 제약을 깨지 않는다. 호출부는 반환된 값을
 * 같은 트랜잭션의 쓰기에 쓴다.
 *
 * @param tx 진행 중인 트랜잭션
 * @param organizations `organizations` 컬렉션 참조
 * @param selfOrgId 발급 대상 기관 — 자기 자신이 그 코드의 주인인 경우는 충돌이 아니다
 * @throws 후보를 모두 소진하면 Error (코드 공간이 좁아졌다는 신호이므로 조용히 넘기지 않는다)
 */
export async function allocateInviteCode(
    tx: Transaction,
    organizations: CollectionReference,
    selfOrgId: string,
): Promise<string> {
    for (let attempt = 1; attempt <= MAX_ALLOCATION_ATTEMPTS; attempt++) {
        const candidate = generateInviteCodeCandidate();
        const dupSnap = await tx.get(
            organizations.where("inviteCode", "==", candidate),
        );
        if (!dupSnap.docs.some((d) => d.id !== selfOrgId)) {
            return candidate;
        }
    }
    throw new Error(
        `초대코드 후보 ${MAX_ALLOCATION_ATTEMPTS}회 모두 충돌 (orgId=${selfOrgId})`,
    );
}

/**
 * 초대코드를 문서에 쓸 때의 필드 쌍.
 *
 * `inviteCodeIssuedAt` 은 **코드의 나이**를 기관이 볼 수 있게 하려고 남긴다. 초대코드에는
 * 만료·회전 정책이 없다 — 한 번 나간 코드는 무기한 유효하고, 퇴사자나 단체 대화방에서 코드를
 * 본 사람은 계속 그 기관에 가입할 수 있다. 자동 만료는 온보딩을 끊고 전 기관 재공지를
 * 유발하는 제품 결정이라 아직 넣지 않았고, 그 대신 **관리자가 "이 코드는 언제 나간 것인가"를
 * 보고 스스로 재발급을 판단**할 수 있게 한다(직원 관리 화면).
 *
 * 나이 표시만으로는 관리자가 스스로 들여다봐야 보인다. 정작 재발급이 필요한 순간은 **사람이
 * 나가는 순간**이므로, 직원을 퇴사·비활성 처리한 직후 재발급을 권하는 안내를 함께 띄운다
 * (`src/lib/inviteCodeRotation.ts`). 자동으로 갈지는 않는다 — 아직 가입하지 않은 다른 직원의
 * 온보딩이 말없이 끊기기 때문이고, 그건 자동 만료를 넣지 않은 것과 같은 이유다. 나중에 자동 만료를 도입할 때도
 * 이 필드가 기준이 되므로 마이그레이션이 필요 없다.
 *
 * 두 필드를 **항상 함께** 쓰기 위해 이 헬퍼를 둔다 — 코드만 갱신되고 발급 시각이 옛 값으로
 * 남으면, 화면이 "오래된 코드"라고 잘못 알려 주는 쪽이 아무것도 안 보여 주는 것보다 나쁘다.
 *
 * `FieldValue.serverTimestamp()` 대신 `Timestamp.now()` 를 쓴다 — 발급 콜러블이 **방금 쓴
 * 값을 그대로 클라이언트에 돌려줘야** 화면이 다시 읽지 않고 갱신할 수 있다. 서버 시계라는
 * 점은 같고, 이 필드는 권한 판단에 쓰이지 않는다(테넌트 위조는 firestore.rules 가 막는다).
 */
export function inviteCodeFields(code: string): {
    inviteCode: string;
    inviteCodeIssuedAt: Timestamp;
} {
    return { inviteCode: code, inviteCodeIssuedAt: Timestamp.now() };
}
