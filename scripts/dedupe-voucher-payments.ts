/**
 * 이미 쌓인 바우처 결제 중복 정리 — 기본은 READ-ONLY 드라이런.
 *
 * 판정은 업로드 중복 차단과 **같은 함수**(src/utils/voucherPaymentRules.ts 의 selectNewVoucherRows ·
 * voucherFingerprint)를 쓴다. 기관마다 문서를 업로드 순서(createdAt/uploadedAt)대로 다시 '업로드'해
 * 보면서, 그때 중복 차단이 있었다면 저장되지 않았을 문서만 삭제 대상으로 고른다.
 *  - 지문은 결제 내용만 본다(업로드 메타·순번 제외, 레거시 필드명 정규화).
 *  - 개수 기준이라 한 파일 안의 같은 행 2개(한 업로드 묶음 안)는 그대로 둔다.
 *  - 같은 결제의 가장 이른 업로드를 남기고 뒤에 다시 올라온 것을 지운다.
 *
 * 삭제(--execute)는 세 가지가 모두 있어야 한다:
 *   --execute  +  --org=<기관ID>  +  FIREBASE_MIGRATION_PROD_CONFIRM=YES
 * 삭제 전에 대상 원본을 backups/voucher-dedupe/ (gitignore 대상)에 JSON 으로 저장하고,
 * 백업 저장이 실패하면 삭제하지 않는다. 백업에는 개인정보가 들어 있으니 확인 후 지운다.
 *
 * 실행 (PowerShell, gcloud ADC 필요):
 *   npx tsx scripts/dedupe-voucher-payments.ts                       # 전 기관 드라이런
 *   npx tsx scripts/dedupe-voucher-payments.ts --org=<기관ID>        # 한 기관 드라이런
 *   $env:FIREBASE_MIGRATION_PROD_CONFIRM = 'YES'; npx tsx scripts/dedupe-voucher-payments.ts --org=<기관ID> --execute
 */
import { initializeApp, applicationDefault } from 'firebase-admin/app';
import { getFirestore, Timestamp, type QueryDocumentSnapshot } from 'firebase-admin/firestore';
import * as fs from 'fs';
import * as path from 'path';
import { fileURLToPath } from 'url';
import { selectNewVoucherRows, type VoucherFingerprintSource } from '../src/utils/voucherPaymentRules';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const rc = JSON.parse(fs.readFileSync(path.join(ROOT, '.firebaserc'), 'utf8'));
const PROJECT_ID: string = rc?.projects?.default;
if (!PROJECT_ID) throw new Error('.firebaserc 에서 기본 프로젝트를 찾지 못했습니다.');

const args = process.argv.slice(2);
const execute = args.includes('--execute');
const orgArg = args.find(a => a.startsWith('--org='))?.slice('--org='.length).trim() || '';

if (execute) {
  if (!orgArg) {
    console.error('🛑 --execute 는 --org=<기관ID> 와 함께만 실행할 수 있습니다(한 기관씩).');
    process.exit(1);
  }
  if (process.env.FIREBASE_MIGRATION_PROD_CONFIRM !== 'YES') {
    console.error('🛑 운영 DB 삭제입니다. FIREBASE_MIGRATION_PROD_CONFIRM=YES 환경변수가 필요합니다.');
    process.exit(1);
  }
}

initializeApp({ projectId: PROJECT_ID, credential: applicationDefault() });
const db = getFirestore();

/** 같은 사람이 이만큼(ms) 안에 연달아 저장한 문서는 한 업로드 묶음으로 본다(청크 커밋 간격 흡수). */
const SESSION_GAP_MS = 2 * 60 * 1000;
const DELETE_BATCH = 400;

type Item = { snap: QueryDocumentSnapshot; data: VoucherFingerprintSource & Record<string, unknown>; at: number };

function mask(name: unknown): string {
  const s = String(name ?? '').trim();
  return s.length <= 1 ? s : s[0] + '*'.repeat(s.length - 1);
}
function uploadedAtMs(d: Record<string, unknown>): number {
  const t = d.createdAt ?? d.uploadedAt;
  if (t instanceof Timestamp) return t.toMillis();
  const parsed = Date.parse(String(t ?? ''));
  return Number.isFinite(parsed) ? parsed : 0; // 시각 없는 옛 문서는 가장 먼저 업로드된 것으로 본다
}
/** 백업 JSON 직렬화 — Timestamp 는 복원 가능하도록 seconds/nanoseconds 를 남긴다 */
function serialize(v: unknown): unknown {
  if (v instanceof Timestamp) return { __timestamp: true, seconds: v.seconds, nanoseconds: v.nanoseconds, iso: v.toDate().toISOString() };
  if (Array.isArray(v)) return v.map(serialize);
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, serialize(x)]));
  return v;
}

/** 기관 한 곳의 삭제 대상 — 업로드 묶음 순서대로 중복 차단을 재현한다 */
function findDuplicates(items: Item[]): Item[] {
  const sorted = [...items].sort((a, b) => a.at - b.at || a.snap.id.localeCompare(b.snap.id));
  const sessions: Item[][] = [];
  for (const it of sorted) {
    const cur = sessions[sessions.length - 1];
    const last = cur?.[cur.length - 1];
    if (cur && last && String(last.data.uploadedBy ?? '') === String(it.data.uploadedBy ?? '') && it.at - last.at <= SESSION_GAP_MS) {
      cur.push(it);
    } else {
      sessions.push([it]);
    }
  }
  const kept: VoucherFingerprintSource[] = [];
  const toDelete: Item[] = [];
  for (const session of sessions) {
    const { fresh, duplicates } = selectNewVoucherRows(kept, session.map(s => s.data));
    kept.push(...fresh);
    const dupSet = new Set(duplicates);
    session.forEach(s => { if (dupSet.has(s.data)) toDelete.push(s); });
  }
  return toDelete;
}

async function main() {
  console.log(`프로젝트: ${PROJECT_ID} | 모드: ${execute ? '⚡ 삭제 실행' : '🔍 드라이런(읽기 전용)'}${orgArg ? ` | 기관: ${orgArg}` : ' | 전 기관'}\n`);

  let q: FirebaseFirestore.Query = db.collection('voucherPayments');
  if (orgArg) q = q.where('orgId', '==', orgArg);
  const snap = await q.get();
  console.log(`대상 문서: ${snap.size}건`);

  const byOrg = new Map<string, Item[]>();
  snap.docs.forEach(d => {
    const data = d.data() as VoucherFingerprintSource & Record<string, unknown>;
    const org = String(data.orgId ?? '(없음)');
    const arr = byOrg.get(org) ?? [];
    arr.push({ snap: d, data, at: uploadedAtMs(data) });
    byOrg.set(org, arr);
  });

  let totalDelete = 0;
  const deleteByOrg = new Map<string, Item[]>();
  for (const [org, items] of [...byOrg.entries()].sort()) {
    const dups = findDuplicates(items);
    if (dups.length === 0) continue;
    deleteByOrg.set(org, dups);
    totalDelete += dups.length;
    const perMonth = new Map<string, { total: number; dup: number }>();
    items.forEach(i => {
      const ym = String(i.data.yearMonth ?? '(없음)');
      const cur = perMonth.get(ym) ?? { total: 0, dup: 0 };
      cur.total++;
      perMonth.set(ym, cur);
    });
    dups.forEach(i => { perMonth.get(String(i.data.yearMonth ?? '(없음)'))!.dup++; });
    console.log(`\n기관 ${org}: 문서 ${items.length}건 중 삭제 대상 ${dups.length}건`);
    [...perMonth.entries()].sort().forEach(([ym, c]) => {
      if (c.dup > 0) console.log(`  ${ym}: ${c.total}건 → ${c.total - c.dup}건 (중복 ${c.dup}건)`);
    });
    dups.slice(0, 5).forEach(i => console.log(
      `  · ${i.snap.id} ${mask(i.data.beneficiaryName)} ${i.data.paymentType} 승인=${i.data.approvedAt} 시작=${i.data.startTime} 금액=${i.data.amount}`));
  }
  console.log(`\n삭제 대상 합계: ${totalDelete}건 (기관 ${deleteByOrg.size}곳)`);

  if (!execute) {
    console.log('\n드라이런 — 아무것도 삭제하지 않았습니다.');
    return;
  }
  const targets = deleteByOrg.get(orgArg) ?? [];
  if (targets.length === 0) {
    console.log('\n삭제할 중복이 없습니다.');
    return;
  }

  // 삭제 전 백업 — 실패하면 여기서 예외로 중단된다(삭제 없음)
  const backupDir = path.join(ROOT, 'backups', 'voucher-dedupe');
  fs.mkdirSync(backupDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const backupPath = path.join(backupDir, `${orgArg}-${stamp}.json`);
  fs.writeFileSync(backupPath, JSON.stringify({
    projectId: PROJECT_ID,
    orgId: orgArg,
    createdAt: new Date().toISOString(),
    count: targets.length,
    docs: targets.map(t => ({ id: t.snap.id, data: serialize(t.data) })),
  }, null, 2), 'utf8');
  console.log(`\n백업 저장: ${path.relative(ROOT, backupPath)} (${targets.length}건 — 개인정보 포함, 확인 후 삭제)`);

  let deleted = 0;
  for (let i = 0; i < targets.length; i += DELETE_BATCH) {
    const batch = db.batch();
    targets.slice(i, i + DELETE_BATCH).forEach(t => batch.delete(t.snap.ref));
    await batch.commit();
    deleted += Math.min(DELETE_BATCH, targets.length - i);
    console.log(`  삭제 ${deleted}/${targets.length}`);
  }
  console.log(`\n완료: ${deleted}건 삭제`);
}

main().catch(e => { console.error(e); process.exit(1); });
