/**
 * 고아(orphan) 반별 매칭 정리 스크립트
 *
 * 이용자(beneficiaries) 문서를 삭제해도 그 이용자의 `classMatchings` 문서는 남는다.
 * 남은 매칭은 이름을 해석할 수 없어 반별 매칭 화면에 문서 ID가 그대로 노출되고,
 * 반별 일정 fan-out에서도 존재하지 않는 이용자를 대상으로 잡는다.
 *
 * 이 스크립트는 `beneficiaryId`가 실제 이용자 문서를 가리키지 않는 매칭을 전체 월에 걸쳐 삭제한다.
 * (앱은 현재 보고 있는 월만 정리하므로, 과거 월까지 한 번에 훑을 때 이 스크립트를 쓴다)
 *
 * 안전장치는 scripts/migrate-template.ts 와 동일하다:
 *   ① 자격증명이 없으면 에뮬레이터(127.0.0.1:8080, demo-project) 접속
 *   ② `--run` 이 없으면 드라이런 (읽기만)
 *   ③ 운영 접속은 FIREBASE_MIGRATION_PROD_CONFIRM=YES 2중 컨펌 필수
 *
 * 실행:
 *   npx tsx scripts/cleanup-orphan-class-matchings.ts                  # 에뮬레이터 드라이런
 *   npx tsx scripts/cleanup-orphan-class-matchings.ts --run            # 에뮬레이터 실제 삭제
 *   GOOGLE_APPLICATION_CREDENTIALS=<sa.json> FIREBASE_MIGRATION_PROD_CONFIRM=YES \
 *     npx tsx scripts/cleanup-orphan-class-matchings.ts --org=<orgId> --run   # 운영 (백업 먼저: npm run db-export)
 */
import { getApps, initializeApp, applicationDefault } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import dotenv from 'dotenv';

dotenv.config();

const args = process.argv.slice(2);
const dryRun = !args.includes('--run');
const ONLY_ORG = args.find(a => a.startsWith('--org='))?.slice('--org='.length);

const isProduction = !!process.env.GOOGLE_APPLICATION_CREDENTIALS;

if (getApps().length === 0) {
  if (!isProduction) {
    process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:8080';
    initializeApp({ projectId: 'demo-project' });
    console.log('ℹ️ 로컬 에뮬레이터에 연결되었습니다 (demo-project).');
  } else {
    if (process.env.FIREBASE_MIGRATION_PROD_CONFIRM !== 'YES') {
      console.error('\n🛑 [보안 경고] 실제 운영(Production) 데이터베이스 접속이 감지되었습니다!');
      console.error('   실행하려면 FIREBASE_MIGRATION_PROD_CONFIRM=YES 를 함께 전달해 2차 컨펌하세요.\n');
      process.exit(1);
    }
    initializeApp({ credential: applicationDefault() });
    console.log('⚠️ [경고] 실제 운영(Production) 데이터베이스에 직접 연결되었습니다!');
  }
}

const db = getFirestore();
const BATCH_SIZE = 450;

async function cleanupOrg(orgId: string, orgName: string): Promise<number> {
  // 이용자 ID 집합 (org 단위 전량 조회)
  const benSnap = await db.collection('beneficiaries').where('orgId', '==', orgId).get();
  const benIds = new Set(benSnap.docs.map(d => d.id));

  const matchSnap = await db.collection('classMatchings').where('organizationId', '==', orgId).get();

  // 안전 가드: 이용자가 0명인데 매칭이 남아 있으면 조회 실패/권한 문제일 수 있으므로 손대지 않는다.
  if (benIds.size === 0 && matchSnap.size > 0) {
    console.log(`\n🏢 [${orgId}] ${orgName}`);
    console.log(`   ⏭️  이용자 0명 + 매칭 ${matchSnap.size}건 — 비정상 상태로 판단해 건너뜁니다(수동 확인 필요).`);
    return 0;
  }

  const orphans = matchSnap.docs.filter(d => {
    const beneficiaryId = String(d.data().beneficiaryId || '');
    return !beneficiaryId || !benIds.has(beneficiaryId);
  });

  console.log(`\n🏢 [${orgId}] ${orgName}`);
  console.log(`   이용자 ${benIds.size}명 / 매칭 ${matchSnap.size}건 / 고아 ${orphans.length}건`);
  if (orphans.length === 0) return 0;

  // 월별 요약 출력
  const byMonth = new Map<string, number>();
  for (const d of orphans) {
    const ym = String(d.data().yearMonth || '(월없음)');
    byMonth.set(ym, (byMonth.get(ym) ?? 0) + 1);
  }
  for (const [ym, count] of [...byMonth.entries()].sort()) {
    console.log(`     - ${ym}: ${count}건`);
  }

  if (dryRun) {
    console.log(`   🔍 Dry-Run — 삭제하지 않았습니다.`);
    return orphans.length;
  }

  let deleted = 0;
  for (let i = 0; i < orphans.length; i += BATCH_SIZE) {
    const chunk = orphans.slice(i, i + BATCH_SIZE);
    const batch = db.batch();
    chunk.forEach(d => batch.delete(d.ref));
    await batch.commit();
    deleted += chunk.length;
    if (i + BATCH_SIZE < orphans.length) await new Promise(r => setTimeout(r, 100));
  }
  console.log(`   ✅ ${deleted}건 삭제 완료`);
  return deleted;
}

async function main() {
  console.log(`\n==================================================`);
  console.log(`🧹 고아 반별 매칭 정리`);
  console.log(`🔒 모드: ${dryRun ? '🔍 Dry-Run (DB 변경 없음)' : '⚡ LIVE RUN (실제 삭제)'}`);
  console.log(`==================================================`);

  const orgSnap = await db.collection('organizations').get();
  const orgs = orgSnap.docs.filter(d => !ONLY_ORG || d.id === ONLY_ORG);
  if (orgs.length === 0) {
    console.log('ℹ️ 대상 기관이 없습니다.');
    return;
  }

  let total = 0;
  for (const orgDoc of orgs) {
    total += await cleanupOrg(orgDoc.id, String(orgDoc.data().name || ''));
  }

  console.log(`\n──────────────────────────────────────────────────`);
  console.log(`📌 합계: ${total}건 ${dryRun ? '(삭제 예정)' : '삭제됨'}`);
  if (dryRun && total > 0) {
    console.log(`   실제로 지우려면 --run 을 붙여 다시 실행하세요.`);
  }
  console.log(`──────────────────────────────────────────────────\n`);
}

main().catch(err => {
  console.error('❌ 실행 실패:', err);
  process.exit(1);
});
