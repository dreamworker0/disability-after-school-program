/**
 * 고아 이용자 참조 진단 스크립트 (READ-ONLY — 쓰기 없음)
 *
 * 삭제된 이용자를 계속 가리키는 문서가 얼마나 있는지 컬렉션별로 센다.
 * 참조 목록은 `src/lib/firestore/beneficiaryReferences.ts` 를 그대로 공유하므로
 * 앱의 삭제 가드와 이 진단이 갈라지지 않는다.
 *
 * Firestore 보안 규칙으로는 "다른 컬렉션에 참조가 없음"을 증명할 수 없어
 * 차단을 강제할 수 없다. 차단은 저장 계층(beneficiaryDeletionGuard)이 맡고,
 * 이 스크립트는 이미 생긴 고아를 찾아내는 **탐지 장치** 역할이다.
 *
 * 실행:
 *   npx tsx scripts/diagnose-orphan-beneficiary-refs.ts                # 에뮬레이터
 *   GOOGLE_APPLICATION_CREDENTIALS=<sa.json> \
 *     npx tsx scripts/diagnose-orphan-beneficiary-refs.ts [--org=<orgId>]   # 운영(읽기 전용)
 */
import { getApps, initializeApp, applicationDefault } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import dotenv from 'dotenv';
import {
  BENEFICIARY_REFERENCES,
  BENEFICIARY_REFERENCE_EXCLUSIONS,
} from '../src/lib/firestore/beneficiaryReferences';

dotenv.config();

const ONLY_ORG = process.argv.find(a => a.startsWith('--org='))?.slice('--org='.length);
const isProduction = !!process.env.GOOGLE_APPLICATION_CREDENTIALS;

if (getApps().length === 0) {
  if (!isProduction) {
    process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:8080';
    initializeApp({ projectId: 'demo-project' });
    console.log('ℹ️ 로컬 에뮬레이터에 연결되었습니다 (demo-project).');
  } else {
    // 읽기 전용이므로 2중 컨펌은 요구하지 않는다.
    initializeApp({ credential: applicationDefault() });
    console.log('ℹ️ 운영 데이터베이스에 읽기 전용으로 연결되었습니다.');
  }
}

const db = getFirestore();

interface OrgResult {
  orgId: string;
  orgName: string;
  benCount: number;
  /** name 필드가 비었거나 없는 이용자 — 앱의 목록 쿼리에서 누락될 수 있다 */
  namelessBeneficiaries: string[];
  perCollection: { collection: string; label: string; policy: string; orphans: number; ignored: number; total: number }[];
}

async function diagnoseOrg(orgId: string, orgName: string): Promise<OrgResult> {
  const benSnap = await db.collection('beneficiaries').where('orgId', '==', orgId).get();
  const benIds = new Set(benSnap.docs.map(d => d.id));

  // name 필드가 없는 문서는 orderBy('name') 쿼리에서 통째로 제외된다(Firestore 동작).
  // 그러면 존재하는 이용자인데도 이름 해석에 실패해 화면에 문서 ID 가 노출된다.
  // 앱의 getBeneficiaries 는 orderBy 를 걷어냈지만, 데이터 자체가 이상한지도 확인해 둔다.
  const namelessBeneficiaries = benSnap.docs
    .filter(d => {
      const name = d.get('name');
      return typeof name !== 'string' || name.trim() === '';
    })
    .map(d => d.id);

  const perCollection: OrgResult['perCollection'] = [];
  for (const ref of BENEFICIARY_REFERENCES) {
    const snap = await db.collection(ref.collection).where(ref.orgField, '==', orgId).get();
    const orphanIds = new Map<string, number>();
    let ignored = 0;
    for (const d of snap.docs) {
      const beneficiaryId = d.get(ref.field);
      // 값이 비어 있는 문서는 "이용자 미지정"(예: 반 공통 활동계획)이라 고아가 아니다.
      if (typeof beneficiaryId !== 'string' || beneficiaryId === '') continue;
      if (benIds.has(beneficiaryId)) continue;
      // 삭제 가드가 세지 않는 문서(ignoreWhen — 예: 활동기록 툼스톤 status:'hidden')는
      // 고아로 세지 않는다. 가드가 삭제를 허용한 결과라 우회 흔적이 아니다.
      // (functions/src/scheduler/auditOrphanReferences.ts 와 같은 기준)
      if (ref.ignoreWhen && d.get(ref.ignoreWhen.field) === ref.ignoreWhen.value) {
        ignored++;
        continue;
      }
      orphanIds.set(beneficiaryId, (orphanIds.get(beneficiaryId) ?? 0) + 1);
    }
    const orphans = [...orphanIds.values()].reduce((a, b) => a + b, 0);
    perCollection.push({
      collection: ref.collection,
      label: ref.label,
      policy: ref.policy,
      orphans,
      ignored,
      total: snap.size,
    });
  }

  return { orgId, orgName, benCount: benIds.size, namelessBeneficiaries, perCollection };
}

async function main() {
  console.log('\n==================================================');
  console.log('🔎 고아 이용자 참조 진단 (읽기 전용)');
  console.log('==================================================');
  console.log(`대상 컬렉션: ${BENEFICIARY_REFERENCES.map(r => r.collection).join(', ')}`);
  console.log(`제외(사유는 beneficiaryReferences.ts 주석 참고): ${BENEFICIARY_REFERENCE_EXCLUSIONS.join(', ')}`);

  const orgSnap = await db.collection('organizations').get();
  const orgs = orgSnap.docs.filter(d => !ONLY_ORG || d.id === ONLY_ORG);
  if (orgs.length === 0) {
    console.log('ℹ️ 대상 기관이 없습니다.');
    return;
  }

  const totals = new Map<string, number>();
  let namelessTotal = 0;
  const purgeCandidates: { orgId: string; orgName: string; status: string; deletedAt: string }[] = [];
  const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);

  for (const orgDoc of orgs) {
    const orgData = orgDoc.data();
    const result = await diagnoseOrg(orgDoc.id, String(orgData.name || ''));
    const hasOrphans = result.perCollection.some(c => c.orphans > 0);
    const status = String(orgData.status || '(없음)');

    console.log(`\n──────────────────────────────────────────────`);
    console.log(`🏢 [${result.orgId}] ${result.orgName} — 이용자 ${result.benCount}명 · 상태 ${status}`);

    // autoPurgeOrgs 는 deleted/withdrawn + deletedAt 30일 경과 기관을 자동 영구삭제한다.
    // 이제 기관의 도메인 데이터까지 전량 지우므로, 대상이 있으면 배포 전에 확인해야 한다.
    if (status === 'deleted' || status === 'withdrawn') {
      const deletedAtRaw = orgData.deletedAt;
      const deletedAt: Date | null =
        deletedAtRaw && typeof deletedAtRaw.toDate === 'function' ? deletedAtRaw.toDate() : null;
      const overdue = deletedAt ? deletedAt <= thirtyDaysAgo : false;
      const stamp = deletedAt ? deletedAt.toISOString().slice(0, 10) : '(deletedAt 없음)';
      console.log(`   ${overdue ? '🛑' : '🔹'} 영구삭제 대기 — deletedAt ${stamp}${overdue ? ' (30일 경과, 다음 스케줄에 전량 삭제됨)' : ''}`);
      if (overdue) purgeCandidates.push({ orgId: result.orgId, orgName: result.orgName, status, deletedAt: stamp });
    }

    if (result.namelessBeneficiaries.length > 0) {
      console.log(`   🔸 이름(name)이 비어 있는 이용자 ${result.namelessBeneficiaries.length}명 — 목록 쿼리에서 누락될 수 있음`);
      console.log(`      문서 ID: ${result.namelessBeneficiaries.join(', ')}`);
      console.log(`      → 이용자 관리에서 이름을 채우면 해결됩니다(삭제 대상 아님).`);
      namelessTotal += result.namelessBeneficiaries.length;
    }

    for (const c of result.perCollection) {
      if (c.ignored > 0) {
        console.log(`   ℹ️ ${c.label}(${c.collection}): 삭제된 이용자의 제외 대상 문서(툼스톤 등) ${c.ignored}건 — 고아로 세지 않음`);
      }
    }

    if (!hasOrphans) {
      console.log('   ✅ 고아 참조 없음');
      continue;
    }
    for (const c of result.perCollection) {
      if (c.orphans === 0) continue;
      const mark = c.policy === 'block' ? '🛑' : '⚠️';
      console.log(`   ${mark} ${c.label}(${c.collection}): 고아 ${c.orphans}건 / 전체 ${c.total}건 [${c.policy}]`);
      totals.set(c.collection, (totals.get(c.collection) ?? 0) + c.orphans);
    }
  }

  console.log(`\n──────────────────────────────────────────────`);
  if (totals.size === 0) {
    console.log('📌 전체 합계: 고아 참조 없음');
  } else {
    console.log('📌 전체 합계');
    for (const [col, count] of [...totals.entries()].sort()) {
      console.log(`   - ${col}: ${count}건`);
    }
    console.log('\n💡 classMatchings 는 scripts/cleanup-orphan-class-matchings.ts 로 정리할 수 있습니다.');
    console.log('   activityRecords(정책 block)에 고아가 있다면 삭제 전에 남은 기록이므로');
    console.log('   지우기 전에 반드시 내용을 확인하세요 — 정산·증빙 근거일 수 있습니다.');
  }
  if (namelessTotal > 0) {
    console.log(`\n🔸 이름이 비어 있는 이용자 합계: ${namelessTotal}명`);
    console.log('   고아가 아니라 데이터 결함입니다. 이름을 채우면 됩니다.');
  }
  if (purgeCandidates.length > 0) {
    console.log(`\n🛑 배포 전 확인 필요 — autoPurgeOrgs 즉시 삭제 대상 ${purgeCandidates.length}곳`);
    for (const p of purgeCandidates) {
      console.log(`   - [${p.orgId}] ${p.orgName} (${p.status}, deletedAt ${p.deletedAt})`);
    }
    console.log('   이전에는 users·기관 문서만 지웠지만, 이제 이 기관들의 이용자·활동기록·');
    console.log('   바우처 결제까지 전량 삭제됩니다. 되돌릴 수 없으니 배포 전에 확인하세요.');
    console.log('   보존이 필요하면 npm run db-export 로 백업하거나 status 를 되돌리세요.');
  }
  console.log(`──────────────────────────────────────────────\n`);
}

main().catch(err => {
  console.error('❌ 실행 실패:', err);
  process.exit(1);
});
