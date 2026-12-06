/**
 * 실행 스크립트 — activityPlans 반 공통 문서 → 이용자별 문서 fan-out 마이그레이션
 *
 * ⚠️ 운영 데이터를 변경합니다. **기본은 DRY-RUN**이며, 실제 쓰기는 `--execute` 플래그가 있을 때만 수행합니다.
 *    (구현계획서 §12 3단계. 드라이런 분석은 migrate-activity-plans-dryrun.ts 참고.)
 *
 * 안전 설계(드라이런 2026-06-02 결과 반영):
 *   1) DRY-RUN 기본. `--execute` 없으면 무엇을 할지 출력만 하고 종료.
 *   2) 고아(orphan) 문서는 **절대 건드리지 않음** — 삭제도, 변경도 하지 않고 그대로 둔다.
 *      (group 없음 / 해당 (월,반) classMatchings 없음 → 멤버십 불명이라 펼칠 수 없음)
 *   3) 멱등성: 같은 (date, beneficiaryId, timeSlot) 이용자별 문서가 이미 있으면 생성 생략(덮어쓰기 금지).
 *      → 중단 후 재실행해도 안전.
 *   4) 원자성: 한 반 공통 문서의 "이용자별 생성 + 원본 삭제"는 같은 WriteBatch에 묶는다.
 *      배치는 all-or-nothing 이므로, 생성이 커밋되기 전에 원본이 사라지는 일이 없다.
 *   5) 백업: --execute 시 삭제 대상(반 공통) 문서 원본을 로컬 JSON으로 먼저 저장(롤백 보조).
 *   6) 추적: 생성되는 모든 이용자별 문서에 migratedFrom(원본ID), migrationTag, migratedAt 를 남긴다.
 *      → 롤백 시 migrationTag 로 일괄 식별/삭제 가능.
 *
 * 실행:
 *   # 드라이런(기본) — 특정 기관부터 검증
 *   GOOGLE_APPLICATION_CREDENTIALS=<sa.json> FIREBASE_PROJECT_ID=disability-after-school \
 *     npx tsx scripts/migrate-activity-plans-execute.ts --org=<orgId>
 *
 *   # 실제 적용
 *   ... npx tsx scripts/migrate-activity-plans-execute.ts --org=<orgId> --execute
 *
 *   --org      특정 기관만. (권장: 소수 기관부터 --execute 검증 후 전체)
 *   --month    특정 월(YYYY-MM)만.
 *   --execute  실제 쓰기 수행. 없으면 드라이런.
 *   --tag      생성 문서에 남길 migrationTag. 기본 'migrate-YYYYMMDDTHHmmss'.
 */
import { initializeApp, applicationDefault } from 'firebase-admin/app';
import { getFirestore, FieldValue, type DocumentReference } from 'firebase-admin/firestore';
import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

function getArg(name: string): string | undefined {
  const prefix = `--${name}=`;
  const hit = process.argv.find(a => a.startsWith(prefix));
  return hit ? hit.slice(prefix.length) : undefined;
}
const hasFlag = (name: string) => process.argv.includes(`--${name}`);

const ONLY_ORG = getArg('org');
const ONLY_MONTH = getArg('month');
const EXECUTE = hasFlag('execute');
const TAG = getArg('tag') ?? `migrate-${new Date().toISOString().replace(/[-:]/g, '').slice(0, 15)}`;

const PROJECT_ID = process.env.FIREBASE_PROJECT_ID;
if (!PROJECT_ID) throw new Error('FIREBASE_PROJECT_ID 환경변수가 설정되지 않았습니다.');

initializeApp({ projectId: PROJECT_ID, credential: applicationDefault() });
const db = getFirestore();

const yearMonthOf = (date: string): string => (date || '').slice(0, 7);
const userDocKey = (date: string, beneficiaryId: string, timeSlot: string): string =>
  `${date}|${beneficiaryId}|${timeSlot}`;
const membershipKey = (yearMonth: string, group: string): string => `${yearMonth}|${group}`;

const BATCH_LIMIT = 450; // Firestore 배치 상한(500) 여유

/** 한 반 공통 문서를 펼치는 작업 단위: 신규 이용자별 문서들 + 원본 삭제 */
interface FanOutUnit {
  source: { id: string; data: Record<string, unknown> };
  creates: Array<Record<string, unknown>>; // 신규 이용자별 문서 데이터(beneficiaryId 포함)
}

interface OrgPlan {
  orgId: string;
  orgName: string;
  units: FanOutUnit[];     // 실행될 작업
  newDocs: number;
  skippedExisting: number;
  orphans: number;         // 건드리지 않을 고아
}

async function planOrg(orgId: string, orgName: string): Promise<OrgPlan> {
  // 멤버십
  const matchSnap = await db.collection('classMatchings').where('organizationId', '==', orgId).get();
  const membership = new Map<string, Set<string>>();
  matchSnap.docs.forEach(d => {
    const m = d.data();
    const ym = String(m.yearMonth || ''), grp = String(m.group || ''), ben = String(m.beneficiaryId || '');
    if (!ym || !grp || !ben) return;
    const k = membershipKey(ym, grp);
    if (!membership.has(k)) membership.set(k, new Set());
    membership.get(k)!.add(ben);
  });

  // 활동계획
  const planSnap = await db.collection('activityPlans').where('orgId', '==', orgId).get();
  const existingUserKeys = new Set<string>();
  const commonDocs: Array<{ id: string; data: Record<string, unknown> }> = [];

  planSnap.docs.forEach(d => {
    const data = d.data();
    const date = String(data.date || '');
    if (ONLY_MONTH && yearMonthOf(date) !== ONLY_MONTH) return;
    const ben = data.beneficiaryId ? String(data.beneficiaryId) : '';
    const timeSlot = data.timeSlot ? String(data.timeSlot) : '';
    if (ben) {
      existingUserKeys.add(userDocKey(date, ben, timeSlot));
    } else {
      commonDocs.push({ id: d.id, data });
    }
  });

  const plan: OrgPlan = { orgId, orgName, units: [], newDocs: 0, skippedExisting: 0, orphans: 0 };

  for (const c of commonDocs) {
    const date = String(c.data.date || '');
    const group = c.data.group ? String(c.data.group) : '';
    const timeSlot = c.data.timeSlot ? String(c.data.timeSlot) : '';

    if (!group) { plan.orphans++; continue; } // ORPHAN-A: 건드리지 않음
    const members = membership.get(membershipKey(yearMonthOf(date), group));
    if (!members || members.size === 0) { plan.orphans++; continue; } // ORPHAN-B: 건드리지 않음

    const creates: Array<Record<string, unknown>> = [];
    for (const ben of members) {
      if (existingUserKeys.has(userDocKey(date, ben, timeSlot))) { plan.skippedExisting++; continue; }
      // 원본 필드를 보존하되 id 제거, beneficiaryId/추적필드 부여
      const { id: _ignore, ...rest } = c.data as Record<string, unknown> & { id?: unknown };
      creates.push({
        ...rest,
        beneficiaryId: ben,
        migratedFrom: c.id,
        migrationTag: TAG,
        migratedAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });
      // 같은 실행 내 중복 생성 방지를 위해 키 등록
      existingUserKeys.add(userDocKey(date, ben, timeSlot));
      plan.newDocs++;
    }

    // 펼칠 멤버가 모두 이미 존재(creates 비어있음)해도 원본은 삭제 대상(이용자별로 이미 커버됨)
    plan.units.push({ source: { id: c.id, data: c.data }, creates });
  }

  return plan;
}

function writeBackup(plans: OrgPlan[]): string {
  const dir = join(process.cwd(), 'backups');
  mkdirSync(dir, { recursive: true });
  const file = join(dir, `activity-plans-migration-${TAG}.json`);
  const payload = plans.flatMap(p =>
    p.units.map(u => ({ orgId: p.orgId, sourceId: u.source.id, sourceData: u.source.data })));
  writeFileSync(file, JSON.stringify({ tag: TAG, createdAt: new Date().toISOString(), deletedCommonDocs: payload }, null, 2), 'utf8');
  return file;
}

async function commitPlan(plan: OrgPlan): Promise<{ created: number; deleted: number }> {
  const col = db.collection('activityPlans');
  let created = 0, deleted = 0;
  let batch = db.batch();
  let opCount = 0;

  const flush = async () => { if (opCount > 0) { await batch.commit(); batch = db.batch(); opCount = 0; } };

  for (const unit of plan.units) {
    const unitOps = unit.creates.length + 1; // creates + 1 delete
    // 한 unit(생성+삭제)이 배치 경계에 걸치지 않도록, 넘치면 먼저 flush
    if (opCount + unitOps > BATCH_LIMIT) await flush();

    for (const data of unit.creates) {
      batch.set(col.doc(), data);
      opCount++; created++;
    }
    batch.delete(col.doc(unit.source.id));
    opCount++; deleted++;
  }
  await flush();
  return { created, deleted };
}

function printPlan(p: OrgPlan) {
  console.log(`\n🏢 [${p.orgId}] ${p.orgName}`);
  console.log(`   처리 대상 반 공통: ${p.units.length}건 → 생성 ${p.newDocs} / 생략(기존) ${p.skippedExisting} / 삭제 ${p.units.length}`);
  if (p.orphans > 0) console.log(`   ❗ 고아 ${p.orphans}건 — 건드리지 않고 그대로 둠`);
}

async function main() {
  console.log(`🚚 activityPlans fan-out 마이그레이션`);
  console.log(`   모드: ${EXECUTE ? '⚠ EXECUTE(실제 쓰기)' : 'DRY-RUN(쓰기 없음)'} | 기관: ${ONLY_ORG ?? '전체'} | 월: ${ONLY_MONTH ?? '전체'} | tag: ${TAG}`);

  const plans: OrgPlan[] = [];
  if (ONLY_ORG) {
    const od = await db.collection('organizations').doc(ONLY_ORG).get();
    plans.push(await planOrg(ONLY_ORG, od.exists ? String(od.data()?.name ?? '(이름없음)') : '(없음)'));
  } else {
    const orgsSnap = await db.collection('organizations').get();
    for (const od of orgsSnap.docs) plans.push(await planOrg(od.id, String(od.data()?.name ?? '(이름없음)')));
  }

  plans.forEach(printPlan);

  const sum = (k: 'newDocs' | 'skippedExisting' | 'orphans') => plans.reduce((a, p) => a + p[k], 0);
  const totalDelete = plans.reduce((a, p) => a + p.units.length, 0);
  console.log(`\n📊 총계: 생성 ${sum('newDocs')} / 삭제 ${totalDelete} / 생략 ${sum('skippedExisting')} / 고아(보존) ${sum('orphans')}`);

  if (!EXECUTE) {
    console.log(`\n✅ DRY-RUN 완료 — 변경 없음. 실제 적용하려면 --execute 를 추가하세요.`);
    return;
  }

  // ── EXECUTE ──
  const backupFile = writeBackup(plans);
  console.log(`\n💾 백업 저장: ${backupFile} (삭제될 반 공통 문서 원본 ${totalDelete}건)`);

  let created = 0, deleted = 0;
  for (const p of plans) {
    const r = await commitPlan(p);
    created += r.created; deleted += r.deleted;
    console.log(`   ✔ [${p.orgId}] 생성 ${r.created} / 삭제 ${r.deleted}`);
  }
  console.log(`\n✅ 적용 완료 — 생성 ${created} / 삭제 ${deleted} (migrationTag=${TAG})`);
  console.log(`   롤백: 생성분은 activityPlans where migrationTag==${TAG} 삭제, 삭제분은 ${backupFile} 로 복원.`);
}

main().catch(err => { console.error('❌ 마이그레이션 실패:', err); process.exit(1); });
