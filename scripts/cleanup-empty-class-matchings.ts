/**
 * 빈(내용 없는) 반별 매칭 정리 스크립트
 *
 * 반별 매칭 화면은 그 달의 모든 활성 이용자에 대해 빈 행을 만들어 둔다(미배정 칸에
 * 보여 주려고). 예전에는 저장할 때 그 빈 행까지 전부 서버에 썼기 때문에, 배정 정보가
 * 하나도 없는 `classMatchings` 문서가 이용자 수만큼 매달 쌓였다. 다음 달 화면은 전월
 * 매칭을 이월하므로 한 번 쌓이면 계속 복제됐다.
 *
 * 앱은 2026-08 부터 빈 행을 저장하지 않는다(`hasClassMatchingContent`). 이 스크립트는
 * 그 이전에 쌓인 잔재를 지운다. 판정 기준은 앱과 **같은 함수**를 쓴다 — 각자 판정하면
 * "앱은 안 만드는데 스크립트는 못 찾는" 상태로 갈라진다.
 *
 * 지우는 것: group·staffId·staffIds·staffNameOverride·reasonForReducedHours 가
 * 전부 비어 있는 문서. 하나라도 값이 있으면 손대지 않는다.
 * (이용자 문서가 사라진 고아 매칭은 별개 문제다 — cleanup-orphan-class-matchings.ts)
 *
 * 안전장치는 scripts/migrate-template.ts 와 동일하다:
 *   ① 자격증명이 없으면 에뮬레이터(127.0.0.1:8080, demo-project) 접속
 *   ② `--run` 이 없으면 드라이런 (읽기만)
 *   ③ 운영 접속은 FIREBASE_MIGRATION_PROD_CONFIRM=YES 2중 컨펌 필수
 *
 * 실행:
 *   npx tsx scripts/cleanup-empty-class-matchings.ts                   # 에뮬레이터 드라이런
 *   npx tsx scripts/cleanup-empty-class-matchings.ts --run             # 에뮬레이터 실제 삭제
 *   GOOGLE_APPLICATION_CREDENTIALS=<sa.json> FIREBASE_MIGRATION_PROD_CONFIRM=YES \
 *     npx tsx scripts/cleanup-empty-class-matchings.ts --org=<orgId> --run  # 운영 (백업 먼저: npm run db-export)
 */
import { getApps, initializeApp, applicationDefault } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import dotenv from 'dotenv';
import { hasClassMatchingContent } from '../src/types/classMatching';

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
  const matchSnap = await db.collection('classMatchings').where('organizationId', '==', orgId).get();
  if (matchSnap.empty) return 0;

  const empties = matchSnap.docs.filter(d => {
    const data = d.data();
    return !hasClassMatchingContent({
      group: String(data.group ?? ''),
      staffId: String(data.staffId ?? ''),
      staffIds: Array.isArray(data.staffIds) ? data.staffIds.map(String) : undefined,
      staffNameOverride: data.staffNameOverride == null ? undefined : String(data.staffNameOverride),
      reasonForReducedHours: data.reasonForReducedHours == null ? undefined : String(data.reasonForReducedHours),
    });
  });

  console.log(`\n🏢 [${orgId}] ${orgName}`);
  console.log(`   매칭 ${matchSnap.size}건 / 빈 문서 ${empties.length}건`);
  if (empties.length === 0) return 0;

  // 안전 가드: 전부가 빈 문서라면 조회 이상(필드명 변경 등)일 수 있으므로 손대지 않는다.
  // 정상 기관이라면 배정된 매칭이 최소 몇 건은 있다. 확신이 없으면 지우지 않는 쪽으로 실패한다.
  if (empties.length === matchSnap.size) {
    console.log(`   ⏭️  전량이 빈 문서로 판정됨 — 비정상 상태로 보고 건너뜁니다(수동 확인 필요).`);
    return 0;
  }

  // 월별 요약 출력
  const byMonth = new Map<string, number>();
  for (const d of empties) {
    const ym = String(d.data().yearMonth || '(월없음)');
    byMonth.set(ym, (byMonth.get(ym) ?? 0) + 1);
  }
  for (const [ym, count] of [...byMonth.entries()].sort()) {
    console.log(`     - ${ym}: ${count}건`);
  }

  if (dryRun) {
    console.log(`   🔍 Dry-Run — 삭제하지 않았습니다.`);
    return empties.length;
  }

  let deleted = 0;
  for (let i = 0; i < empties.length; i += BATCH_SIZE) {
    const chunk = empties.slice(i, i + BATCH_SIZE);
    const batch = db.batch();
    chunk.forEach(d => batch.delete(d.ref));
    await batch.commit();
    deleted += chunk.length;
    if (i + BATCH_SIZE < empties.length) await new Promise(r => setTimeout(r, 100));
  }
  console.log(`   ✅ ${deleted}건 삭제 완료`);
  return deleted;
}

async function main() {
  console.log(`\n==================================================`);
  console.log(`🧹 빈 반별 매칭 정리`);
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
