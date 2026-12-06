/**
 * setCustomClaims 에뮬레이터 통합 테스트
 *
 * users/{uid} 문서 변경 시 Auth Custom Claims가 올바르게 동기화되는지 검증.
 *
 * 예전 이 파일은 트리거 로직을 **복사해서** 테스트했다. 그래서 "role 변경 없으면
 * 스킵"이라는 잘못된 동작을 정답으로 굳혀 두었고, claims 어긋남이 영구히 복구되지
 * 않는 구멍을 잡지 못했다. 지금은 실제 배포되는 syncCustomClaims 를 그대로 부른다.
 */
import {
    initializeTestApp,
    clearFirestoreData,
    clearAuthUsers,
} from "./emulator.setup";
import { getAuth } from "firebase-admin/auth";

initializeTestApp();

const auth = getAuth();

import { syncCustomClaims } from "../utils/customClaims";

describe("setCustomClaims — 에뮬레이터 통합 테스트", () => {
    beforeEach(async () => {
        await clearFirestoreData();
        await clearAuthUsers();
    });

    afterAll(async () => {
        await clearFirestoreData();
        await clearAuthUsers();
    });

    it("사용자 문서 생성 시 Claims 설정 (role + orgId)", async () => {
        await auth.createUser({ uid: "user-claims-001", email: "c1@example.com" });

        await syncCustomClaims("user-claims-001", { role: "admin", organizationId: "org-001" });

        const user = await auth.getUser("user-claims-001");
        expect(user.customClaims).toEqual({ role: "admin", orgId: "org-001" });
    });

    it("role 변경 시 Claims 업데이트 (employee → admin)", async () => {
        await auth.createUser({ uid: "user-claims-002", email: "c2@example.com" });

        await syncCustomClaims("user-claims-002", { role: "employee", organizationId: "org-001" });
        await syncCustomClaims("user-claims-002", { role: "admin", organizationId: "org-001" });

        const user = await auth.getUser("user-claims-002");
        expect(user.customClaims).toEqual({ role: "admin", orgId: "org-001" });
    });

    it("문서 삭제 시 Claims 초기화", async () => {
        await auth.createUser({ uid: "user-claims-003", email: "c3@example.com" });
        await auth.setCustomUserClaims("user-claims-003", { role: "admin", orgId: "org-001" });

        await syncCustomClaims("user-claims-003", null);

        const user = await auth.getUser("user-claims-003");
        expect(user.customClaims).toEqual({});
    });

    it("이미 일치하면 쓰지 않는다 (불필요한 API 호출 방지)", async () => {
        await auth.createUser({ uid: "user-claims-004", email: "c4@example.com" });
        await auth.setCustomUserClaims("user-claims-004", { role: "employee", orgId: "org-001" });

        const result = await syncCustomClaims("user-claims-004", {
            role: "employee",
            organizationId: "org-001",
        });

        expect(result).toBe("in-sync");
        const user = await auth.getUser("user-claims-004");
        expect(user.customClaims).toEqual({ role: "employee", orgId: "org-001" });
    });

    /**
     * ⭐ 회귀 방지 — 이것이 실제 장애 시나리오다.
     * 문서는 그대로인데 계정의 claims 만 비어 있는 상태에서, 문서에 쓰기가
     * 일어나면(값 변화 없이 저장만 해도) claims 가 복구돼야 한다.
     */
    it("문서가 그대로여도 claims 가 비어 있으면 복구한다", async () => {
        await auth.createUser({ uid: "user-claims-005", email: "c5@example.com" });
        await auth.setCustomUserClaims("user-claims-005", { role: "admin", orgId: "org-001" });

        // 외부 스크립트 등이 claims 를 날려버린 상황
        await auth.setCustomUserClaims("user-claims-005", {});

        const result = await syncCustomClaims("user-claims-005", {
            role: "admin",
            organizationId: "org-001",
        });

        expect(result).toBe("updated");
        const user = await auth.getUser("user-claims-005");
        expect(user.customClaims).toEqual({ role: "admin", orgId: "org-001" });
    });

    it("Auth에 존재하지 않는 UID → 에러 없이 스킵", async () => {
        await expect(
            syncCustomClaims("non-existent-uid", { role: "admin", organizationId: "org-001" })
        ).resolves.toBe("no-auth-user");
    });
});
