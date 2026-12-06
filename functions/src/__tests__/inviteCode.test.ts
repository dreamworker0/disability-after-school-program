/**
 * inviteCode — 초대코드 생성·할당 단위 테스트.
 *
 * 초대코드는 그 기관의 이용자 민감정보 전체를 여는 단일 자격증명이다. 그래서 값 자체의
 * 성질이 보안 경계고, 이 파일이 그것을 고정한다:
 *  1. `Math.random()` 이 아니라 CSPRNG (그래서 값이 예측되지 않는다)
 *  2. 길이 6 — joinOrganization 이 그 길이만 받는다
 *  3. 혼동 문자(O/0, I/1) 없음 — 사람이 받아 적고 구두로 전달한다
 *  4. **다른 기관이 쓰는 코드는 절대 반환하지 않는다** (중복 = 직원 오배정)
 *  5. 자기 기관이 그 코드의 주인인 경우는 충돌이 아니다 (재발급 재시도)
 *  6. 후보를 모두 소진하면 조용히 넘기지 않고 throw 한다
 */
import {
    INVITE_CODE_ALPHABET,
    INVITE_CODE_LENGTH,
    allocateInviteCode,
    generateInviteCodeCandidate,
    inviteCodeFields,
} from "../utils/inviteCode";

/** organizations 컬렉션 + 트랜잭션 흉내. `owners` 는 코드 → 그 코드를 쓰는 기관 id 목록. */
function fakeTx(owners: Record<string, string[]>) {
    const queried: string[] = [];
    const organizations = {
        where: (_field: string, _op: string, value: string) => ({ value }),
    };
    const tx = {
        get: async (q: { value: string }) => {
            queried.push(q.value);
            return { docs: (owners[q.value] ?? []).map((id) => ({ id })) };
        },
    };
    // 실제 타입은 Transaction/CollectionReference 지만, 여기서는 쓰이는 두 메서드만 흉내낸다.
    return {
        tx: tx as unknown as Parameters<typeof allocateInviteCode>[0],
        organizations: organizations as unknown as Parameters<typeof allocateInviteCode>[1],
        queried,
    };
}

describe("generateInviteCodeCandidate", () => {
    it("길이 6, 허용 알파벳만 쓴다 (혼동 문자 O/0·I/1 없음)", () => {
        const allowed = new RegExp(`^[${INVITE_CODE_ALPHABET}]{${INVITE_CODE_LENGTH}}$`);
        for (let i = 0; i < 500; i++) {
            const code = generateInviteCodeCandidate();
            expect(code).toHaveLength(6);
            expect(code).toMatch(allowed);
            expect(code).not.toMatch(/[O0I1]/);
        }
    });

    it("Math.random 을 쓰지 않는다 (CSPRNG 경로)", () => {
        // Math.random 을 고정값으로 스텁해도 출력이 변해야 한다 —
        // Math.random 기반이면 같은 값만 반복해서 나온다.
        const spy = jest.spyOn(Math, "random").mockReturnValue(0.42);
        try {
            const codes = new Set(
                Array.from({ length: 50 }, () => generateInviteCodeCandidate()),
            );
            expect(codes.size).toBeGreaterThan(1);
            expect(spy).not.toHaveBeenCalled();
        } finally {
            spy.mockRestore();
        }
    });

    it("연속 생성이 서로 다르다 (충돌이 사실상 없다)", () => {
        const codes = new Set(
            Array.from({ length: 2000 }, () => generateInviteCodeCandidate()),
        );
        // 32^6 ≈ 10.7억 중 2000개 — 생일 충돌 기대값이 0에 가깝다.
        expect(codes.size).toBe(2000);
    });
});

describe("allocateInviteCode", () => {
    it("아무도 안 쓰는 코드를 그대로 반환한다", async () => {
        const { tx, organizations, queried } = fakeTx({});

        const code = await allocateInviteCode(tx, organizations, "org-1");

        expect(code).toHaveLength(6);
        expect(queried).toEqual([code]); // 1회 조회로 끝난다
    });

    it("다른 기관이 쓰는 코드는 반환하지 않는다", async () => {
        // 첫 후보가 무엇이 될지 모르므로, 모든 후보를 선점당한 상태로 만들어
        // '충돌이면 절대 반환하지 않는다'를 확인한다.
        const owners = new Proxy({} as Record<string, string[]>, {
            get: () => ["org-victim"],
        });
        const { tx, organizations } = fakeTx(owners);

        await expect(allocateInviteCode(tx, organizations, "org-1")).rejects.toThrow(
            /충돌/,
        );
    });

    it("자기 기관이 주인인 코드는 충돌이 아니다", async () => {
        const owners = new Proxy({} as Record<string, string[]>, {
            get: () => ["org-1"], // 발급 대상 자신
        });
        const { tx, organizations, queried } = fakeTx(owners);

        const code = await allocateInviteCode(tx, organizations, "org-1");

        expect(code).toHaveLength(6);
        expect(queried).toHaveLength(1);
    });

    it("충돌하면 다른 후보로 다시 시도한다", async () => {
        let call = 0;
        const organizations = {
            where: (_f: string, _o: string, value: string) => ({ value }),
        } as unknown as Parameters<typeof allocateInviteCode>[1];
        const tx = {
            // 첫 조회만 선점된 것으로 응답한다
            get: async (_q: { value: string }) => ({
                docs: ++call === 1 ? [{ id: "org-other" }] : [],
            }),
        } as unknown as Parameters<typeof allocateInviteCode>[0];

        const code = await allocateInviteCode(tx, organizations, "org-1");

        expect(call).toBe(2);
        expect(code).toHaveLength(6);
    });
});

describe("inviteCodeFields", () => {
    it("코드와 발급 시각을 항상 함께 돌려준다", () => {
        const fields = inviteCodeFields("ABCDEF");

        // 코드만 갱신되고 발급 시각이 옛 값으로 남으면 화면이 "오래된 코드"라고 잘못 알려 준다.
        expect(Object.keys(fields).sort()).toEqual(["inviteCode", "inviteCodeIssuedAt"]);
        expect(fields.inviteCode).toBe("ABCDEF");
    });

    it("발급 시각은 지금이다 (호출부가 그대로 클라이언트에 돌려줄 수 있어야 한다)", () => {
        const before = Date.now();
        const ms = inviteCodeFields("ABCDEF").inviteCodeIssuedAt.toMillis();
        const after = Date.now();

        expect(ms).toBeGreaterThanOrEqual(before);
        expect(ms).toBeLessThanOrEqual(after);
    });
});
