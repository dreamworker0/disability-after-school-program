/**
 * sendAdminNotice — 기관 안 공지 콜러블 단위 테스트.
 *
 * 고정하는 보장 (2026-12 보안 점검):
 *  - 제목·내용 길이를 서버에서도 제한한다(화면 maxLength 와 같다)
 *  - 비활성화된 사용자가 남은 토큰으로 공지를 보내지 못한다
 *  - 알림에 보낸 사람의 역할을 서버가 붙인다 — 이름을 '원장'으로 바꿔도 '(직원)'이 보인다
 */

const mockRateLimit = jest.fn();
jest.mock("../utils/rateLimit", () => ({ checkRateLimitByUid: (...a: unknown[]) => mockRateLimit(...a) }));

const mockCallerActive = jest.fn();
jest.mock("../utils/callerGuard", () => ({ assertCallerActive: (...a: unknown[]) => mockCallerActive(...a) }));

const mockInApp = jest.fn();
const mockPush = jest.fn();
jest.mock("../utils/sendNotification", () => ({
    createInAppNotificationForOrg: (...a: unknown[]) => mockInApp(...a),
    sendPushToOrg: (...a: unknown[]) => mockPush(...a),
}));

const users = new Map<string, Record<string, unknown>>();
jest.mock("firebase-admin/firestore", () => ({
    getFirestore: () => ({
        collection: () => ({
            doc: (id: string) => ({
                get: async () => ({ exists: users.has(id), data: () => users.get(id) }),
            }),
        }),
    }),
}));

import fft from "firebase-functions-test";
import { HttpsError } from "firebase-functions/v2/https";
import { sendAdminNotice } from "../utils/sendAdminNotice";

const testEnv = fft({ projectId: "demo-send-admin-notice" });
const wrapped = testEnv.wrap(sendAdminNotice);

type Data = Record<string, unknown>;
const call = (data: Data, uid = "emp-1") => wrapped({ data, auth: { uid, token: {} } } as never);

describe("sendAdminNotice", () => {
    afterAll(() => testEnv.cleanup());
    beforeEach(() => {
        jest.clearAllMocks();
        users.clear();
        users.set("emp-1", { role: "employee", organizationId: "org-a", name: "원장", status: "active" });
        users.set("adm-1", { role: "admin", organizationId: "org-a", name: "김관리", status: "active" });
        mockRateLimit.mockResolvedValue(undefined);
        mockCallerActive.mockResolvedValue(undefined);
        mockInApp.mockResolvedValue(undefined);
        mockPush.mockResolvedValue(undefined);
        jest.spyOn(console, "log").mockImplementation(() => undefined);
        jest.spyOn(console, "error").mockImplementation(() => undefined);
    });

    it("알림 본문에 보낸 사람의 역할을 붙인다 — 이름을 '원장'으로 바꾼 직원은 '(직원)'으로 보인다", async () => {
        await call({ orgId: "org-a", title: "회의", message: "3시 회의" });
        expect(mockInApp).toHaveBeenCalledWith("org-a", "admin_notice", "회의", "원장(직원): 3시 회의", null);
    });

    it("관리자는 '(관리자)'로 보인다", async () => {
        await call({ orgId: "org-a", title: "회의", message: "3시 회의" }, "adm-1");
        expect(mockInApp.mock.calls[0][3]).toBe("김관리(관리자): 3시 회의");
    });

    it.each([
        ["제목 101자", { title: "가".repeat(101), message: "내용" }],
        ["내용 501자", { title: "제목", message: "가".repeat(501) }],
        ["제목이 문자열이 아님", { title: { x: 1 }, message: "내용" }],
        ["공백뿐인 내용", { title: "제목", message: "   " }],
    ])("%s 이면 보내지 않는다", async (_label, patch) => {
        await expect(call({ orgId: "org-a", ...patch })).rejects.toMatchObject({ code: "invalid-argument" });
        expect(mockInApp).not.toHaveBeenCalled();
        expect(mockPush).not.toHaveBeenCalled();
    });

    it("비활성화된 사용자는 보내지 못한다", async () => {
        mockCallerActive.mockRejectedValue(new HttpsError("permission-denied", "비활성화된 계정은 이 작업을 할 수 없습니다."));
        await expect(call({ orgId: "org-a", title: "회의", message: "3시" })).rejects.toMatchObject({
            code: "permission-denied",
        });
        expect(mockInApp).not.toHaveBeenCalled();
        expect(mockPush).not.toHaveBeenCalled();
    });

    it("다른 기관에는 보내지 못한다", async () => {
        await expect(call({ orgId: "org-b", title: "회의", message: "3시" })).rejects.toMatchObject({
            code: "permission-denied",
        });
        expect(mockInApp).not.toHaveBeenCalled();
    });
});
