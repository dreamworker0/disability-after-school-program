/**
 * 기존 사용자 전체에 Custom Claims를 일괄 설정하는 마이그레이션 스크립트
 *
 * 사용법:
 *   cd functions && npx tsx ../scripts/migrateCustomClaims.ts           # 드라이런(기본) — 바뀔 내용만 출력
 *   cd functions && npx tsx ../scripts/migrateCustomClaims.ts --apply   # 실제 반영 (운영 DB 직결 주의)
 *
 * setCustomClaims 트리거가 실패해 claims 가 어긋났을 때 전체를 재동기화하는 복구 도구다.
 * 목표 claims 는 functions/src/utils/customClaims.ts 의 desiredClaims 와 같은 규칙을 따른다 —
 * 특히 퇴사(resigned)·비활성(disabled) 사용자는 **빈 claims** 다. 예전 버전은 문서의 role/orgId 를
 * 그대로 다시 부여해, 실행하는 순간 회수된 사용자의 기관 접근 claims 가 되살아났다.
 */
import { initializeApp, cert, type ServiceAccount } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";
import { readFileSync, existsSync } from "fs";
import { resolve } from "path";

// Firebase Admin 초기화 (서비스 계정 키 파일 또는 기본 인증)
const saPath = resolve(__dirname, "../functions/serviceAccountKey.json");
if (existsSync(saPath)) {
    const sa = JSON.parse(readFileSync(saPath, "utf-8")) as ServiceAccount;
    initializeApp({ credential: cert(sa) });
} else {
    // GOOGLE_APPLICATION_CREDENTIALS 환경변수 또는 gcloud 기본 인증 사용
    initializeApp();
}

const db = getFirestore();
const auth = getAuth();
const APPLY = process.argv.includes("--apply");

// functions/src/utils/customClaims.ts 의 REVOKED_STATUSES 와 같아야 한다 (별도 패키지라 import 불가).
const REVOKED_STATUSES = new Set(["disabled", "resigned"]);

function desiredClaims(data: Record<string, unknown>): Record<string, unknown> {
    if (typeof data.status === "string" && REVOKED_STATUSES.has(data.status)) return {};
    return {
        role: typeof data.role === "string" && data.role ? data.role : "employee",
        orgId: typeof data.organizationId === "string" && data.organizationId ? data.organizationId : null,
    };
}

async function migrate() {
    console.log("🔄 Custom Claims 마이그레이션 시작...\n");

    const usersSnap = await db.collection("users").get();
    console.log(`총 ${usersSnap.size}명의 사용자 발견\n`);

    let success = 0;
    let skipped = 0;
    let failed = 0;

    for (const userDoc of usersSnap.docs) {
        const uid = userDoc.id;
        const data = userDoc.data();
        const claims = desiredClaims(data);
        const label = Object.keys(claims).length === 0
            ? `claims 비움 (status=${String(data.status)})`
            : `role=${String(claims.role)}, orgId=${String(claims.orgId)}`;

        try {
            if (APPLY) {
                await auth.setCustomUserClaims(uid, claims);
            } else {
                await auth.getUser(uid); // 드라이런에서도 Auth 계정 존재 여부는 확인한다
            }
            console.log(`  ${APPLY ? "✅" : "🔎"} ${uid} → ${label}`);
            success++;
        } catch (err: unknown) {
            const authErr = err as { code?: string };
            if (authErr.code === "auth/user-not-found") {
                console.log(`  ⏭ ${uid} — Auth 계정 없음 (스킵)`);
                skipped++;
            } else {
                console.error(`  ❌ ${uid} — 실패:`, (err as Error).message);
                failed++;
            }
        }
    }

    console.log(`\n📊 결과: 성공=${success}, 스킵=${skipped}, 실패=${failed}`);
    console.log(APPLY ? "✅ 반영 완료!" : "ℹ️  드라이런이었습니다. 반영하려면 --apply 를 붙여 다시 실행하세요.");
}

migrate().catch(console.error);
