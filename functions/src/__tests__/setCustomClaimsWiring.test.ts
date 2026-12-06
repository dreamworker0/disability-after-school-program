/**
 * `setCustomClaims` 트리거의 **배선** 단위 테스트.
 *
 * ## 왜 필요한가
 * 양쪽 조각은 이미 잘 덮여 있다 — `customClaims.test.ts`(20개)가 `desiredClaims`·
 * `syncCustomClaims` 를, `ensureAccessRevoked.test.ts`(6개)가 회수 동작을 본다.
 * 그런데 **그 둘을 잇는 트리거 본문**을 검증하는 것은 `setCustomClaims.emulator.test.ts`
 * 뿐이고, 그 파일은 `npm test` 의 `--testPathIgnorePatterns=emulator` 에 걸려
 * **CI 에서 한 번도 실행되지 않는다**(ci.yml 은 `functions && npm test` 와 rules 만 돌린다).
 * 게다가 그 에뮬레이터 테스트에도 **회수(status) 경로는 없다.**
 *
 * 이 배선이 곧 접근 회수의 마지막 그물이라 공백으로 두면 안 된다:
 * `firestore.rules` 는 `users.status` 를 검사하지 않고 claims 만 신뢰하므로,
 * status 만 바뀌고 refresh token·Auth 계정이 살아 있으면 **비활성 처리된 사용자가
 * 기존 토큰으로 계속 접근**한다(무기한). `disableUser` 콜러블이 실패했을 때를 위해
 * 트리거가 같은 일을 한 번 더 보장하는 구조다.
 */

// ── 목킹: 두 조각을 각각 대체하고 "불렸는가" 만 본다 ─────────────────
const mockSyncCustomClaims = jest.fn();
const mockEnsureAccessRevoked = jest.fn();
// isRevokedStatus 는 실제 구현을 쓴다 — 어떤 status 가 회수 대상인지가 이 테스트의 관심사다.
jest.mock("../utils/customClaims", () => {
    const actual = jest.requireActual("../utils/customClaims");
    return {
        isRevokedStatus: actual.isRevokedStatus,
        syncCustomClaims: (...args: unknown[]) => mockSyncCustomClaims(...args),
    };
});
jest.mock("../utils/authRevocation", () => ({
    ensureAccessRevoked: (...args: unknown[]) => mockEnsureAccessRevoked(...args),
}));

import fft from "firebase-functions-test";
import { setCustomClaims } from "../triggers/setCustomClaims";

const testEnv = fft({ projectId: "demo-disability-record" });
const wrapped = testEnv.wrap(setCustomClaims);

const UID = "user-1";

/**
 * users/{uid} 가 `after` 상태로 써진 이벤트를 만든다.
 *
 * `after: null` 은 삭제다 — `makeDocumentSnapshot(null, path)` 이 `exists=false` ·
 * `data() === undefined` 인 비존재 스냅샷을 만들어 주므로, 트리거의
 * `event.data?.after?.data() ?? null` 이 실제 삭제와 같은 경로를 탄다.
 */
function writeEvent(after: Record<string, unknown> | null) {
    const path = `users/${UID}`;
    return {
        params: { uid: UID },
        data: { after: testEnv.firestore.makeDocumentSnapshot(after, path) },
    } as unknown as Parameters<typeof wrapped>[0];
}

describe("setCustomClaims 배선", () => {
    beforeEach(() => {
        jest.clearAllMocks();
        mockSyncCustomClaims.mockResolvedValue("updated");
        mockEnsureAccessRevoked.mockResolvedValue("already-revoked");
        jest.spyOn(console, "log").mockImplementation(() => {});
        jest.spyOn(console, "warn").mockImplementation(() => {});
        jest.spyOn(console, "error").mockImplementation(() => {});
    });

    afterEach(() => jest.restoreAllMocks());

    it("문서에 써진 값을 그대로 syncCustomClaims 에 넘긴다", async () => {
        const after = { role: "admin", organizationId: "org-1", status: "active" };
        await wrapped(writeEvent(after));

        expect(mockSyncCustomClaims).toHaveBeenCalledTimes(1);
        expect(mockSyncCustomClaims).toHaveBeenCalledWith(UID, expect.objectContaining(after));
    });

    it("문서가 삭제되면 null 을 넘긴다 (claims 비우기 경로)", async () => {
        await wrapped(writeEvent(null));
        expect(mockSyncCustomClaims).toHaveBeenCalledWith(UID, null);
    });

    describe("회수 상태면 계정 잠금까지 이어진다", () => {
        // rules 가 status 를 안 보므로, claims 초기화만으로는 기존 토큰이 살아 있다.
        it.each(["disabled", "resigned"])(
            "status=%s 면 ensureAccessRevoked 를 부른다",
            async (status) => {
                await wrapped(writeEvent({ role: "employee", organizationId: "org-1", status }));
                expect(mockEnsureAccessRevoked).toHaveBeenCalledWith(UID);
            },
        );

        it.each(["active", "on_leave", "pending"])(
            "status=%s 는 접근이 열린 상태이므로 부르지 않는다",
            async (status) => {
                await wrapped(writeEvent({ role: "employee", organizationId: "org-1", status }));
                expect(mockEnsureAccessRevoked).not.toHaveBeenCalled();
            },
        );

        it("status 가 없으면 부르지 않는다", async () => {
            await wrapped(writeEvent({ role: "employee", organizationId: "org-1" }));
            expect(mockEnsureAccessRevoked).not.toHaveBeenCalled();
        });

        it("실제로 잠갔을 때만 경고를 남긴다 (이미 잠긴 계정은 소음을 만들지 않는다)", async () => {
            mockEnsureAccessRevoked.mockResolvedValue("revoked");
            await wrapped(writeEvent({ status: "disabled" }));
            expect(console.warn).toHaveBeenCalledWith(expect.stringContaining("계정이 살아 있어 잠갔다"));

            jest.clearAllMocks();
            mockEnsureAccessRevoked.mockResolvedValue("already-revoked");
            await wrapped(writeEvent({ status: "disabled" }));
            expect(console.warn).not.toHaveBeenCalled();
        });
    });

    describe("트리거는 throw 하지 않는다 (cloud-functions 룰 §4)", () => {
        // 트리거가 던지면 Firestore 가 재시도해 같은 실패를 반복한다.
        // 어긋남은 다음 users 쓰기에서 자동 복구되므로 삼키는 것이 맞다.
        it("syncCustomClaims 가 실패해도 조용히 끝난다", async () => {
            mockSyncCustomClaims.mockRejectedValue(new Error("Auth 장애"));
            await expect(wrapped(writeEvent({ status: "active" }))).resolves.toBeUndefined();
            expect(console.error).toHaveBeenCalledWith(
                expect.stringContaining("Claims 설정 실패"),
                expect.any(Error),
            );
        });

        it("ensureAccessRevoked 가 실패해도 조용히 끝난다", async () => {
            mockEnsureAccessRevoked.mockRejectedValue(new Error("Auth 장애"));
            await expect(wrapped(writeEvent({ status: "disabled" }))).resolves.toBeUndefined();
            expect(console.error).toHaveBeenCalled();
        });

        it("sync 가 실패하면 회수 단계로 넘어가지 않는다", async () => {
            // 같은 try 블록이라 sync 실패는 곧 회수 시도 없음이다 — 다음 쓰기가 둘 다 다시 한다.
            mockSyncCustomClaims.mockRejectedValue(new Error("Auth 장애"));
            await wrapped(writeEvent({ status: "disabled" }));
            expect(mockEnsureAccessRevoked).not.toHaveBeenCalled();
        });
    });
});
