/**
 * anonymizeDeletedUser — 삭제된 계정의 users 문서를 지우지 않고 개인정보만 지운다.
 *
 * 고정하는 보장:
 *  - 이름·이메일·전화·사진을 지우고 status=disabled, role/organizationId=null, deletedAt 을 남긴다
 *  - 문서가 없으면(NOT_FOUND) "no-doc" 을 돌려주고 throw 하지 않는다
 *  - 그 밖의 오류는 throw 한다 (호출자가 실패로 집계)
 */
const mockUpdate = jest.fn();
const mockDoc = jest.fn();
jest.mock("firebase-admin/firestore", () => ({
    getFirestore: () => ({
        collection: () => ({
            doc: (id: string) => {
                mockDoc(id);
                return { update: (data: unknown) => mockUpdate(data) };
            },
        }),
    }),
    FieldValue: { serverTimestamp: () => "SERVER_TS" },
}));

import { anonymizeDeletedUser } from "../utils/anonymizeDeletedUser";

describe("anonymizeDeletedUser", () => {
    beforeEach(() => jest.clearAllMocks());

    it("개인정보를 지우고 기관·역할을 비운다", async () => {
        mockUpdate.mockResolvedValue(undefined);

        await expect(anonymizeDeletedUser("uid-1")).resolves.toBe("anonymized");

        expect(mockDoc).toHaveBeenCalledWith("uid-1");
        expect(mockUpdate).toHaveBeenCalledWith({
            name: "*** (탈퇴된 사용자)",
            email: "deleted-user-uid-1@example.com",
            phone: "***-****-****",
            status: "disabled",
            role: null,
            organizationId: null,
            photoURL: "",
            deletedAt: "SERVER_TS",
        });
    });

    it("문서가 없으면 no-doc 을 돌려준다", async () => {
        mockUpdate.mockRejectedValue(Object.assign(new Error("NOT_FOUND"), { code: 5 }));
        await expect(anonymizeDeletedUser("uid-x")).resolves.toBe("no-doc");
    });

    it("그 밖의 오류는 throw 한다", async () => {
        mockUpdate.mockRejectedValue(Object.assign(new Error("UNAVAILABLE"), { code: 14 }));
        await expect(anonymizeDeletedUser("uid-x")).rejects.toThrow("UNAVAILABLE");
    });
});
