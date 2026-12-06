/**
 * auditOrphanReferences — 주 1회 고아 참조 탐지 스케줄러 단위 테스트.
 *
 * Firestore·Discord 를 목킹하고 v2 스케줄 함수의 `.run()` 으로 직접 호출한다.
 * 참조 목록(BENEFICIARY_REFERENCES)은 결정적인 테스트를 위해 두 항목으로 고정한다.
 *
 * 고정하는 보장:
 *  - **읽기 전용** — 고아를 찾아도 어떤 문서도 쓰거나 지우지 않는다 (활동기록은 정산 근거)
 *  - 이용자 미지정(빈 값) 문서는 고아가 아니다 (예: 반 공통 활동계획)
 *  - 승인된 기관만 감사하고, 기관 격리 필드(orgId/organizationId)로 기관별로 본다
 *  - 한 기관 감사가 실패해도 나머지 기관은 계속 본다
 *  - block 정책(보존 대상)에 고아가 있으면 더 심각한 경보, 없으면 알리지 않는다
 *  - Discord 알림은 상위 20건까지만
 *  - 삭제 가드가 세지 않는 문서(ignoreWhen — 활동기록 툼스톤)는 감사도 세지 않는다
 */
type Doc = Record<string, unknown>;
const collections: Record<string, Map<string, Doc>> = {};
const col = (name: string) => (collections[name] ??= new Map());
const writeSpy = jest.fn();
/** 이 기관의 조회는 실패시킨다 (기관별 오류 격리 확인용) */
let failOrgId: string | null = null;

function query(name: string, filters: Array<[string, unknown]>) {
    return {
        where: (field: string, _op: string, value: unknown) => query(name, [...filters, [field, value]]),
        select: () => query(name, filters),
        get: async () => {
            if (failOrgId && filters.some(([, v]) => v === failOrgId)) throw new Error("query failed");
            const docs = [...col(name).entries()]
                .filter(([, d]) => filters.every(([f, v]) => d[f] === v))
                .map(([id, d]) => ({ id, data: () => d, get: (f: string) => d[f] }));
            return { docs, size: docs.length, empty: docs.length === 0 };
        },
        // 쓰기 API 는 모두 감시한다 — 하나라도 호출되면 테스트 실패
        doc: () => ({ set: writeSpy, update: writeSpy, delete: writeSpy }),
        add: writeSpy,
    };
}

jest.mock("firebase-admin/firestore", () => ({
    getFirestore: () => ({
        collection: (name: string) => query(name, []),
        batch: () => ({ set: writeSpy, update: writeSpy, delete: writeSpy, commit: writeSpy }),
        runTransaction: writeSpy,
        bulkWriter: writeSpy,
    }),
}));
const mockDiscord = jest.fn();
jest.mock("../utils/discord", () => ({ sendDiscordAlert: (...a: unknown[]) => mockDiscord(...a) }));
jest.mock("../utils/beneficiaryReferences", () => ({
    BENEFICIARY_REFERENCES: [
        {
            collection: "activityRecords", field: "beneficiaryId", orgField: "orgId", policy: "block", label: "활동기록",
            ignoreWhen: { field: "status", value: "hidden" },
        },
        { collection: "classMatchings", field: "beneficiaryId", orgField: "organizationId", policy: "cascade", label: "반 편성" },
    ],
}));

import { auditOrphanReferences } from "../scheduler/auditOrphanReferences";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const run = () => (auditOrphanReferences as any).run({});
const alert = () => mockDiscord.mock.calls[0][0];

function seedOrg(orgId: string, name: string, status = "approved") {
    col("organizations").set(orgId, { name, status });
}
function seedBeneficiary(id: string, orgId: string) {
    col("beneficiaries").set(id, { orgId });
}

describe("auditOrphanReferences", () => {
    beforeEach(() => {
        for (const k of Object.keys(collections)) delete collections[k];
        failOrgId = null;
        jest.clearAllMocks();
        mockDiscord.mockResolvedValue(undefined);
        jest.spyOn(console, "log").mockImplementation(() => undefined);
        jest.spyOn(console, "warn").mockImplementation(() => undefined);
        jest.spyOn(console, "error").mockImplementation(() => undefined);

        seedOrg("org-a", "A기관");
        seedBeneficiary("b1", "org-a");
    });

    it("고아가 없으면 알리지 않는다", async () => {
        col("activityRecords").set("r1", { orgId: "org-a", beneficiaryId: "b1" });
        await run();
        expect(mockDiscord).not.toHaveBeenCalled();
    });

    it("이용자 미지정(빈 값·없음) 문서는 고아로 보지 않는다", async () => {
        col("activityRecords").set("r1", { orgId: "org-a", beneficiaryId: "" });
        col("activityRecords").set("r2", { orgId: "org-a" });
        col("classMatchings").set("m1", { organizationId: "org-a", beneficiaryId: null });
        await run();
        expect(mockDiscord).not.toHaveBeenCalled();
    });

    it("삭제된 이용자를 가리키는 문서를 컬렉션별로 세어 알린다 — 기관 격리 필드를 따른다", async () => {
        col("activityRecords").set("r1", { orgId: "org-a", beneficiaryId: "gone-1" });
        col("activityRecords").set("r2", { orgId: "org-a", beneficiaryId: "gone-1" });
        col("activityRecords").set("r3", { orgId: "org-a", beneficiaryId: "gone-2" });
        col("classMatchings").set("m1", { organizationId: "org-a", beneficiaryId: "gone-3" });

        await run();

        expect(mockDiscord).toHaveBeenCalledTimes(1);
        expect(alert().title).toContain("4건");
        expect(alert().fields).toEqual([
            { name: "A기관 · 활동기록", value: "3건 / 삭제된 이용자 2명 (block)", inline: false },
            { name: "A기관 · 반 편성", value: "1건 / 삭제된 이용자 1명 (cascade)", inline: false },
        ]);
    });

    it("삭제 가드가 무시하는 툼스톤(status:'hidden')은 고아로 보지 않는다 — 가드와 같은 기준", async () => {
        // 일괄 결석 등으로 생긴 툼스톤만 남은 이용자는 가드가 삭제를 허용한다.
        // 감사가 이걸 세면 정상 삭제 뒤에도 매주 "가드를 우회" 🛑 오경보가 난다.
        col("activityRecords").set("t1", { orgId: "org-a", beneficiaryId: "gone", status: "hidden" });
        col("activityRecords").set("t2", { orgId: "org-a", beneficiaryId: "gone", status: "hidden" });
        await run();
        expect(mockDiscord).not.toHaveBeenCalled();
        expect(writeSpy).not.toHaveBeenCalled(); // 툼스톤도 지우지 않는다 (읽기 전용)
        expect(col("activityRecords").size).toBe(2);
    });

    it("툼스톤과 섞인 실제 기록·status 없는 레거시 기록은 계속 고아로 센다 (fail-closed)", async () => {
        col("activityRecords").set("t1", { orgId: "org-a", beneficiaryId: "gone", status: "hidden" });
        col("activityRecords").set("r1", { orgId: "org-a", beneficiaryId: "gone", status: "completed" });
        col("activityRecords").set("r2", { orgId: "org-a", beneficiaryId: "gone" });
        await run();
        expect(alert().title).toContain("🛑");
        expect(alert().fields).toEqual([
            { name: "A기관 · 활동기록", value: "2건 / 삭제된 이용자 1명 (block)", inline: false },
        ]);
    });

    it("고아를 찾아도 어떤 문서도 쓰거나 지우지 않는다 (읽기 전용)", async () => {
        col("activityRecords").set("r1", { orgId: "org-a", beneficiaryId: "gone-1" });
        col("classMatchings").set("m1", { organizationId: "org-a", beneficiaryId: "gone-2" });

        await run();

        expect(mockDiscord).toHaveBeenCalled();
        expect(writeSpy).not.toHaveBeenCalled();
        expect(col("activityRecords").size).toBe(1);
        expect(col("classMatchings").size).toBe(1);
    });

    it("보존 대상(block)에 고아가 있으면 심각 경보, 종속 데이터만이면 주의 경보", async () => {
        col("activityRecords").set("r1", { orgId: "org-a", beneficiaryId: "gone" });
        await run();
        expect(alert().title).toContain("🛑");
        expect(alert().description).toContain("삭제 가드를 우회");

        jest.clearAllMocks();
        col("activityRecords").clear();
        col("classMatchings").set("m1", { organizationId: "org-a", beneficiaryId: "gone" });
        await run();
        expect(alert().title).toContain("⚠️");
        expect(alert().description).not.toContain("삭제 가드를 우회");
    });

    it("다른 기관의 이용자를 가리키는 문서는 이 기관 입장에서 고아다 (기관 간 참조 탐지)", async () => {
        seedOrg("org-b", "B기관");
        seedBeneficiary("b-of-b", "org-b");
        col("activityRecords").set("r1", { orgId: "org-a", beneficiaryId: "b-of-b" });

        await run();

        expect(alert().fields[0].name).toBe("A기관 · 활동기록");
    });

    it("승인된 기관만 감사한다 (탈퇴·삭제 대기 기관은 purge 대상)", async () => {
        seedOrg("org-w", "탈퇴기관", "withdrawn");
        col("activityRecords").set("r1", { orgId: "org-w", beneficiaryId: "gone" });
        await run();
        expect(mockDiscord).not.toHaveBeenCalled();
    });

    it("한 기관 감사가 실패해도 나머지 기관은 계속 본다", async () => {
        seedOrg("org-b", "B기관");
        col("activityRecords").set("r1", { orgId: "org-b", beneficiaryId: "gone" });
        failOrgId = "org-a";

        await run();

        expect(alert().fields.map((f: { name: string }) => f.name)).toEqual(["B기관 · 활동기록"]);
    });

    it("Discord 알림에는 상위 20건만 넣는다", async () => {
        for (let i = 0; i < 25; i++) {
            seedOrg(`org-${i}`, `기관${i}`);
            col("activityRecords").set(`r${i}`, { orgId: `org-${i}`, beneficiaryId: "gone" });
        }
        await run();
        expect(alert().fields).toHaveLength(20);
        expect(alert().title).toContain("25건");
    });

    it("기관명이 없으면 기관 ID 로 표시한다", async () => {
        col("organizations").set("org-a", { status: "approved" });
        col("activityRecords").set("r1", { orgId: "org-a", beneficiaryId: "gone" });
        await run();
        expect(alert().fields[0].name).toBe("org-a · 활동기록");
    });

    it("승인된 기관이 없으면 조용히 끝난다", async () => {
        col("organizations").clear();
        await expect(run()).resolves.toBeUndefined();
        expect(mockDiscord).not.toHaveBeenCalled();
    });

    it("Discord 발송이 실패해도 스케줄러는 예외로 죽지 않는다", async () => {
        col("activityRecords").set("r1", { orgId: "org-a", beneficiaryId: "gone" });
        mockDiscord.mockRejectedValue(new Error("webhook 429"));
        await expect(run()).resolves.toBeUndefined();
    });
});
