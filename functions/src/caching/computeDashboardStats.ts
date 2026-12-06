import { getFirestore } from "firebase-admin/firestore";
import {
    buildDashboardStats,
    DashboardSourceDocument,
    ParsedData,
} from "./dashboard/builder";

/**
 * SuperAdmin 대시보드 통계를 배치 계산하여 system/ 문서에 캐싱.
 * 활동기록은 전체 기간을 조회해 전체/기관 활동시간과 전월 통계를 정확히 계산한다.
 * 스냅샷 역직렬화(parsing) 비용을 1회로 줄이고, 서브모듈(builder)로 위임한다.
 *
 * 저장 경로:
 *   - system/dashboardStats       (카운터 & 요약)
 *   - system/dashboardTimeSeries  (30일 시계열 & 분포)
 *   - system/dashboardOrgRankings (조직별 데이터)
 */
export async function computeAllDashboardStats(): Promise<void> {
    const startTime = Date.now();
    const db = getFirestore();

    // 1. 컬렉션 병렬 조회
    //
    // ⚠️ select() 로 **집계에 실제로 쓰는 필드만** 받는다. 특히 activityRecords 는 전량을
    // 읽는데(전체 기간 활동시간·전월 대비가 필요), 문서에는 지원내용·활동내용·관찰기록 등
    // 긴 텍스트가 함께 들어 있어 그대로 받으면 페이로드와 메모리가 수 배로 부푼다.
    // 이 함수의 실제 한계는 read 요금보다 512MiB·300s 쪽이라(초과하면 캐시 문서가 갱신되지
    // 않은 채 조용히 낡는다) 역직렬화 비용을 줄이는 것이 실효가 크다.
    // 필드를 늘릴 때는 dashboard/builder.ts 가 읽는 필드와 반드시 맞출 것.
    const [
        orgSnap,
        userSnap,
        recordSnap,
        beneficiarySnap,
        pendingAppSnap,
    ] = await Promise.all([
        // organizations 는 소규모이고 builder 가 메타데이터를 폭넓게 쓰므로 전체 필드를 받는다.
        db.collection("organizations").get(),
        db.collection("users").select("organizationId", "role", "theme", "welcomeDismissed").get(),
        db.collection("activityRecords")
            .select("orgId", "organizationId", "createdBy", "timestamp", "createdAt", "date", "startTime", "endTime")
            .get(),
        db.collection("beneficiaries").select("orgId", "organizationId").get(),
        db.collection("orgApplications").where("status", "==", "pending").count().get(),
    ]);

    // 2. 메모리 상으로 1회 파싱하여 O(N) 순회 준비 (역직렬화 비용 최소화)
    const allOrgs: DashboardSourceDocument[] = orgSnap.docs.map(d => ({ id: d.id, ...d.data() }));
    const allUsers: DashboardSourceDocument[] = userSnap.docs.map(d => ({ id: d.id, ...d.data() }));
    const allRecords: DashboardSourceDocument[] = recordSnap.docs.map(d => ({ id: d.id, ...d.data() }));
    const allBeneficiaries: DashboardSourceDocument[] = beneficiarySnap.docs.map(d => ({ id: d.id, ...d.data() }));

    // 2-0. 테스트 기관(슈퍼관리자 전용)은 실제 서비스 지표가 아니므로 글로벌 집계에서 뺀다.
    // 기관 수뿐 아니라 그 기관에 딸린 사용자·기록·당사자도 함께 빼야 총계가 부풀지 않는다.
    // 기관별 통계는 아래 4번에서 테스트 기관도 그대로 만든다 — 슈퍼관리자 자신의 대시보드는 필요하다.
    const testOrgIds = new Set(allOrgs.filter(o => o.isTestOrg === true).map(o => o.id));
    const orgOf = (d: DashboardSourceDocument) => d.organizationId || d.orgId;
    const notTestOrg = (d: DashboardSourceDocument) => {
        const id = orgOf(d);
        return !id || !testOrgIds.has(id);
    };

    const globalRecords = testOrgIds.size ? allRecords.filter(notTestOrg) : allRecords;
    const parsedData: ParsedData = {
        orgs: testOrgIds.size ? allOrgs.filter(o => !testOrgIds.has(o.id)) : allOrgs,
        users: testOrgIds.size ? allUsers.filter(notTestOrg) : allUsers,
        records: globalRecords,
        totalRecordsCount: globalRecords.length,
        beneficiaries: testOrgIds.size ? allBeneficiaries.filter(notTestOrg) : allBeneficiaries,
        pendingAppsCount: pendingAppSnap.data().count
    };

    // 2-1. 기관별 통계용 사전 버킷팅.
    // buildDashboardStats 는 orgFilterId 로 각 컬렉션을 필터링하므로, 기관마다 전체 배열을 재순회하면
    // O(기관수 × 전체문서수) 가 된다. 큰 배열을 orgId 로 미리 버킷팅해
    // 기관별 호출에는 해당 기관 문서만 넘긴다.
    const bucketBy = (
        arr: DashboardSourceDocument[],
        keyOf: (data: DashboardSourceDocument) => string | undefined,
    ): Map<string, DashboardSourceDocument[]> => {
        const m = new Map<string, DashboardSourceDocument[]>();
        for (const d of arr) {
            const k = keyOf(d);
            if (!k) continue;
            const list = m.get(k);
            if (list) list.push(d); else m.set(k, [d]);
        }
        return m;
    };
    // 버킷은 필터 전 전체 배열로 만든다 — 테스트 기관도 자기 기관 통계는 필요하다.
    const usersByOrg = bucketBy(allUsers, d => d.organizationId);
    const recordsByOrg = bucketBy(allRecords, d => d.organizationId || d.orgId);
    const benByOrg = bucketBy(allBeneficiaries, d => d.organizationId || d.orgId);

    // 3. 글로벌 통계 생성
    const allStats = buildDashboardStats(parsedData, null, startTime);
    
    const writeChunks: {docRef: FirebaseFirestore.DocumentReference, data: FirebaseFirestore.DocumentData}[] = [];
    writeChunks.push({ docRef: db.doc("system/dashboardStats"), data: allStats.dashboardStats });
    writeChunks.push({ docRef: db.doc("system/dashboardTimeSeries"), data: allStats.dashboardTimeSeries });
    writeChunks.push({ docRef: db.doc("system/dashboardOrgRankings"), data: allStats.dashboardOrgRankings });

    // 4. 각 승인된 기관별 통계 생성 (버킷팅한 부분 집합만 넘겨 전체 재순회 회피)
    // topOrgs 는 글로벌 집계 기준이라 테스트 기관이 빠져 있다. 슈퍼관리자가 자기 테스트
    // 기관 대시보드를 열 수 있어야 하므로 여기서 다시 넣어준다.
    const rankedOrgIds = new Set(allStats.dashboardOrgRankings.topOrgs.map(o => o.id));
    const approvedOrgs = [
        ...allStats.dashboardOrgRankings.topOrgs,
        ...allOrgs
            .filter(o => testOrgIds.has(o.id) && o.status === "approved" && !rankedOrgIds.has(o.id))
            .map(o => ({ id: o.id })),
    ];
    for (const org of approvedOrgs) {
        const orgParsed: ParsedData = {
            // 기관 메타데이터 조회용 — 테스트 기관도 찾을 수 있도록 전체 목록을 넘긴다.
            orgs: allOrgs,
            users: usersByOrg.get(org.id) ?? [],
            records: recordsByOrg.get(org.id) ?? [],
            beneficiaries: benByOrg.get(org.id) ?? [],
            totalRecordsCount: recordsByOrg.get(org.id)?.length ?? 0,
            pendingAppsCount: parsedData.pendingAppsCount,
        };
        const orgStats = buildDashboardStats(orgParsed, org.id, startTime);
        writeChunks.push({ docRef: db.doc(`system/dashboardStats_${org.id}`), data: orgStats.dashboardStats });
        writeChunks.push({ docRef: db.doc(`system/dashboardTimeSeries_${org.id}`), data: orgStats.dashboardTimeSeries });
    }

    // 5. 배치 쓰기 처리
    const chunkLimit = 400;
    for (let i = 0; i < writeChunks.length; i += chunkLimit) {
        const chunk = writeChunks.slice(i, i + chunkLimit);
        const batch = db.batch();
        chunk.forEach(w => batch.set(w.docRef, w.data));
        await batch.commit();
    }

    const elapsed = Date.now() - startTime;
    console.log(`[computeDashboardStats] 완료: ${elapsed}ms, orgs=${allStats.dashboardStats.approvedOrgs}, records=${allStats.dashboardStats.totalRecords}, users=${allStats.dashboardStats.totalUsers}, dbWrites=${writeChunks.length}`);
}
