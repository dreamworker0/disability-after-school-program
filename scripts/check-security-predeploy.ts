/**
 * check-security-predeploy — 보안 개선 PR(#60) 배포 전 운영 데이터 점검 (읽기 전용)
 *
 * 아무것도 쓰거나 지우지 않는다. organizations·users 를 읽어 아래 세 가지를 보고한다.
 *   1) 위조 의심 기관 — applicantUid 가 'anonymous-app' 이 아니고 테스트 기관도 아닌 문서
 *      (예전 규칙은 로그인 사용자가 기관 문서를 직접 만들 수 있었다. 정상 신청은 항상 'anonymous-app')
 *   2) 중복 초대코드 — 같은 inviteCode 를 쓰는 승인 기관이 2곳 이상
 *      (배포 후 joinOrganization 이 이 코드로의 가입을 거부한다 → 미리 재발급 필요)
 *   3) 참고: 퇴사·비활성 사용자 수 — 배포 다음 날 03:20 reconcileRevokedAccess 가 계정을 잠근다
 *
 * 개인정보(이메일·전화번호)는 출력하지 않는다. 기관 ID·기관명·상태·생성일만 보인다.
 *
 * 사용법 (프로젝트 루트):
 *   GOOGLE_APPLICATION_CREDENTIALS=<서비스 계정 키 경로> npx tsx scripts/check-security-predeploy.ts
 *   또는 `gcloud auth application-default login` 후 그대로 실행
 */
import { initializeApp, applicationDefault, getApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';

const EXPECTED_PROJECT = 'disability-after-school';

initializeApp({ credential: applicationDefault(), projectId: EXPECTED_PROJECT });
const db = getFirestore();

type Doc = Record<string, unknown>;

function fmtDate(v: unknown): string {
    const ts = v as { toDate?: () => Date } | undefined;
    const d = ts?.toDate ? ts.toDate() : v instanceof Date ? v : null;
    return d ? d.toISOString().slice(0, 10) : '-';
}

async function main(): Promise<void> {
    console.log(`\n🔎 배포 전 점검 (읽기 전용) — 프로젝트: ${getApp().options.projectId}\n`);

    const orgSnap = await db.collection('organizations').get();
    const orgs: Doc[] = orgSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
    console.log(`기관 문서 총 ${orgs.length}건\n`);

    // 1) 위조 의심 기관
    const suspicious = orgs.filter((o) => o.applicantUid !== 'anonymous-app' && o.isTestOrg !== true);
    console.log('━━ 1) 위조 의심 기관 (applicantUid ≠ anonymous-app, 테스트 기관 아님) ━━');
    if (suspicious.length === 0) {
        console.log('  ✅ 없음\n');
    } else {
        console.log(`  ⚠️ ${suspicious.length}건 — 하나씩 눈으로 확인하세요 (오래전 수동 등록 기관일 수도 있음)`);
        for (const o of suspicious) {
            const uidKind = typeof o.applicantUid === 'string' && o.applicantUid ? '로그인 사용자 uid' : '없음';
            console.log(`  - ${o.id} | ${String(o.name ?? '(이름 없음)')} | status=${String(o.status)} | 생성 ${fmtDate(o.createdAt)} | applicantUid: ${uidKind}`);
        }
        console.log('');
    }

    // 2) 중복 초대코드 (승인 기관)
    const byCode = new Map<string, Doc[]>();
    for (const o of orgs) {
        if (o.status !== 'approved' || typeof o.inviteCode !== 'string' || !o.inviteCode) continue;
        const code = o.inviteCode.toUpperCase();
        byCode.set(code, [...(byCode.get(code) ?? []), o]);
    }
    const dups = [...byCode.entries()].filter(([, list]) => list.length > 1);
    console.log('━━ 2) 같은 초대코드를 쓰는 승인 기관 ━━');
    if (dups.length === 0) {
        console.log('  ✅ 없음\n');
    } else {
        console.log(`  ⚠️ ${dups.length}개 코드 — 배포 전에 해당 기관 코드를 재발급하세요`);
        for (const [, list] of dups) {
            // 코드 값 자체는 자격증명이라 출력하지 않는다.
            console.log(`  - 같은 코드: ${list.map((o) => `${o.id}(${String(o.name ?? '')})`).join(', ')}`);
        }
        console.log('');
    }

    // 3) 참고: 퇴사·비활성 사용자
    const revoked = await db.collection('users').where('status', 'in', ['disabled', 'resigned']).count().get();
    console.log('━━ 3) 참고: 퇴사·비활성 사용자 ━━');
    console.log(`  ${revoked.data().count}명 — 배포 다음 날 03:20(KST) 정합 스케줄러가 계정을 잠급니다 (조치 불필요)\n`);
}

main().catch((err) => {
    console.error('❌ 점검 실패:', (err as Error).message);
    console.error('   인증: GOOGLE_APPLICATION_CREDENTIALS 설정 또는 gcloud auth application-default login');
    process.exit(1);
});
