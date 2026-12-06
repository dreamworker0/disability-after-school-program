/**
 * 진단 스크립트(READ-ONLY) — 바우처 결제 취소 행의 형태와 중복 저장 규모를 실데이터로 센다.
 *
 * 1) 취소 행(결제구분에 '취소' 포함)의 금액·시간 부호, 같은 이용자·같은 승인일시의 정상/소급결제 유무,
 *    같은 서비스일자(P열)·같은 이용자·같은 시간(분)의 정상/소급결제 건수(0/1/2+)
 * 2) 결제 내용 지문이 같은 문서를 기관×월별로 센다(순번 포함/제외 둘 다)
 *
 * 쓰기 없음. voucherPayments 컬렉션 전체를 한 번 읽는다(문서 수만큼 읽기 과금).
 * 이용자명·제공인력명은 마스킹해서 출력한다.
 *
 * 실행 (PowerShell, gcloud ADC 필요):
 *   npx tsx scripts/diagnose-voucher-cancel-and-duplicates.ts
 */
import { initializeApp, applicationDefault } from 'firebase-admin/app';
import { getFirestore, Timestamp } from 'firebase-admin/firestore';
import * as fs from 'fs';
import * as path from 'path';
import { fileURLToPath } from 'url';
import { voucherFingerprint, voucherMinutes, type VoucherFingerprintSource } from '../src/utils/voucherPaymentRules';
import { resolveVoucherServiceDate } from '../src/utils/voucherParserUtils';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rc = JSON.parse(fs.readFileSync(path.resolve(__dirname, '..', '.firebaserc'), 'utf8'));
const PROJECT_ID: string = rc?.projects?.default;
if (!PROJECT_ID) throw new Error('.firebaserc 에서 기본 프로젝트를 찾지 못했습니다.');

initializeApp({ projectId: PROJECT_ID, credential: applicationDefault() });
const db = getFirestore();

type Doc = VoucherFingerprintSource & Record<string, unknown> & { _id: string };

function mask(name: unknown): string {
  const s = String(name ?? '').trim();
  return s.length <= 1 ? s : s[0] + '*'.repeat(s.length - 1);
}
function inc<K>(m: Map<K, number>, k: K, by = 1) { m.set(k, (m.get(k) ?? 0) + by); }
function dist(m: Map<string, number>) { return Object.fromEntries([...m.entries()].sort((a, b) => b[1] - a[1])); }
function bucket(n: number) { return n >= 2 ? '2+' : String(n); }
function sign(n: number) { return n > 0 ? '+' : n < 0 ? '-' : '0'; }
function uploadStamp(d: Doc): string {
  const t = d.createdAt ?? d.uploadedAt;
  if (t instanceof Timestamp) return t.toDate().toISOString().slice(0, 19);
  return String(t ?? '(없음)').slice(0, 19);
}
const isCancel = (pt: unknown) => String(pt ?? '').includes('취소');
const isPositive = (pt: unknown) => pt === '정상결제' || pt === '소급결제';
const nameKey = (v: unknown) => String(v ?? '').replace(/\s/g, '');

async function main() {
  console.log(`프로젝트: ${PROJECT_ID} (읽기 전용)\n`);
  const snap = await db.collection('voucherPayments').get();
  const docs: Doc[] = snap.docs.map(d => ({ ...d.data(), _id: d.id }));
  console.log(`voucherPayments 전체: ${docs.length}건`);

  // ── 0. 필드 형상·분포 ──
  const shape = new Map<string, number>();
  const ptDist = new Map<string, number>();
  const stDist = new Map<string, number>();
  const btDist = new Map<string, number>();
  docs.forEach(d => {
    inc(shape, [
      'totalMinutes' in d ? 'totalMinutes' : 'usedHours',
      'providerName' in d ? 'providerName' : 'staffName' in d ? 'staffName' : '(인력없음)',
      'createdAt' in d ? 'createdAt' : 'uploadedAt' in d ? 'uploadedAt' : '(시각없음)',
    ].join('/'));
    inc(ptDist, String(d.paymentType ?? '(없음)'));
    inc(stDist, String(d.serviceType ?? '(없음)'));
    inc(btDist, String(d.businessType ?? '(없음)'));
  });
  console.log('필드 형상:', dist(shape));
  console.log('결제구분(paymentType):', dist(ptDist));
  console.log('serviceType:', dist(stDist));
  console.log('businessType:', dist(btDist));
  const recogCross = new Map<string, number>();
  docs.filter(d => d.serviceType === '인정결제').forEach(d =>
    inc(recogCross, `${String(d.paymentType)}/금액${sign(Number(d.amount) || 0)}/분${sign(voucherMinutes(d))}`));
  console.log('인정결제(serviceType) 행의 결제구분·부호:', dist(recogCross));
  console.log('취소 행의 serviceType:', dist(docs.filter(d => isCancel(d.paymentType))
    .reduce((m, d) => { inc(m, String(d.serviceType ?? '(없음)')); return m; }, new Map<string, number>())));

  // 기관별 인덱스
  const byOrg = new Map<string, Doc[]>();
  docs.forEach(d => {
    const org = String(d.orgId ?? '(없음)');
    const arr = byOrg.get(org); if (arr) arr.push(d); else byOrg.set(org, [d]);
  });

  // ── 1. 취소 행 ──
  const cancels = docs.filter(d => isCancel(d.paymentType));
  console.log(`\n=== 1. 취소 행: ${cancels.length}건 ===`);
  const amtSign = new Map<string, number>();
  const minSign = new Map<string, number>();
  const sameApproved = new Map<string, number>();          // 같은 이용자·같은 승인일시 정상/소급 건수
  const sameApprovedExact = new Map<string, number>();     // + 금액·시작·종료 동일
  const sameDayMins = new Map<string, number>();           // 같은 서비스일자·이용자·분 정상/소급 건수
  const sameDayAny = new Map<string, number>();            // 같은 서비스일자·이용자 정상/소급 건수(시간 무관)
  const sameUploadSameApproved = new Map<string, number>(); // 같은 업로드 묶음 안에서 같은 승인일시 정상/소급
  const samples: string[] = [];

  cancels.forEach(c => {
    inc(amtSign, sign(Number(c.amount) || 0));
    inc(minSign, sign(voucherMinutes(c)));
    const orgDocs = (byOrg.get(String(c.orgId ?? '(없음)')) ?? []).filter(d => isPositive(d.paymentType));
    const cName = nameKey(c.beneficiaryName);
    const cDate = resolveVoucherServiceDate(String(c.startTime ?? ''), String(c.approvedAt ?? ''));
    const cMins = Math.abs(voucherMinutes(c));

    const sa = orgDocs.filter(d => nameKey(d.beneficiaryName) === cName && String(d.approvedAt) === String(c.approvedAt));
    const sae = sa.filter(d => Math.abs(Number(d.amount) || 0) === Math.abs(Number(c.amount) || 0)
      && String(d.startTime) === String(c.startTime) && String(d.endTime) === String(c.endTime));
    const sameDay = orgDocs.filter(d => nameKey(d.beneficiaryName) === cName
      && resolveVoucherServiceDate(String(d.startTime ?? ''), String(d.approvedAt ?? '')) === cDate);
    const sdm = sameDay.filter(d => Math.abs(voucherMinutes(d)) === cMins);
    const sus = sa.filter(d => uploadStamp(d) === uploadStamp(c));

    inc(sameApproved, bucket(sa.length));
    inc(sameApprovedExact, bucket(sae.length));
    inc(sameDayMins, bucket(sdm.length));
    inc(sameDayAny, bucket(sameDay.length));
    inc(sameUploadSameApproved, bucket(sus.length));

    if (samples.length < 15) {
      samples.push(`  org=${String(c.orgId).slice(0, 8)}… ym=${c.yearMonth} ${mask(c.beneficiaryName)} ${c.paymentType} ` +
        `승인=${c.approvedAt} 시작=${c.startTime} 종료=${c.endTime} 금액=${c.amount} 분=${voucherMinutes(c)} seq=${c.seq} ` +
        `| 같은승인일시 정상/소급=${sa.length}(동일내용 ${sae.length}, 같은업로드 ${sus.length}) ` +
        `| 같은날·같은분 정상/소급=${sdm.length} (같은날 전체 ${sameDay.length}: ${sameDay.map(d => voucherMinutes(d)).join(',')}분)`);
      // 같은 날 정상/소급결제 상세 — 취소 뒤 재결제인지(승인일시 선후) 확인용
      sameDay.forEach(d => samples.push(`      ↳ ${d.paymentType} 승인=${d.approvedAt} 시작=${d.startTime} 종료=${d.endTime} ` +
        `금액=${d.amount} 분=${voucherMinutes(d)} seq=${d.seq} serviceType=${d.serviceType} 소급사유=${mask(d.retroactiveReason)}`));
    }
  });
  console.log('금액 부호:', dist(amtSign));
  console.log('시간(분) 부호:', dist(minSign));
  console.log('같은 이용자·같은 승인일시의 정상/소급결제 건수 분포:', dist(sameApproved));
  console.log('  └ 그중 금액·시작·종료까지 같은 것:', dist(sameApprovedExact));
  console.log('  └ 그중 같은 업로드 묶음(createdAt)에 들어 있는 것:', dist(sameUploadSameApproved));
  console.log('같은 서비스일자·이용자·같은 분(分)의 정상/소급결제 건수 분포(짝짓기 대상):', dist(sameDayMins));
  console.log('같은 서비스일자·이용자의 정상/소급결제 건수 분포(시간 무관):', dist(sameDayAny));
  console.log('샘플(최대 15건):');
  samples.forEach(s => console.log(s));

  // ── 2. 중복 문서 (기관×월) ──
  console.log('\n=== 2. 결제 내용 지문이 같은 문서 (기관×월) ===');
  const byOrgMonth = new Map<string, Doc[]>();
  docs.forEach(d => {
    const k = `${String(d.orgId ?? '(없음)')}|${String(d.yearMonth ?? '(없음)')}`;
    const arr = byOrgMonth.get(k); if (arr) arr.push(d); else byOrgMonth.set(k, [d]);
  });

  const orgNames = new Map<string, string>();
  let totalExtraNoSeq = 0;
  let totalExtraWithSeq = 0;
  const rows: string[] = [];
  for (const [k, arr] of [...byOrgMonth.entries()].sort()) {
    const noSeq = new Map<string, number>();
    const withSeq = new Map<string, number>();
    const shapesPerFp = new Map<string, Set<string>>();
    arr.forEach(d => {
      const fp = voucherFingerprint(d);
      inc(noSeq, fp);
      inc(withSeq, voucherFingerprint(d, { includeSeq: true }));
      const s = shapesPerFp.get(fp) ?? new Set<string>();
      s.add('totalMinutes' in d ? 'canon' : 'row'); shapesPerFp.set(fp, s);
    });
    const extraNoSeq = arr.length - noSeq.size;
    const extraWithSeq = arr.length - withSeq.size;
    if (extraNoSeq === 0 && extraWithSeq === 0) continue;
    totalExtraNoSeq += extraNoSeq;
    totalExtraWithSeq += extraWithSeq;
    const mult = new Map<string, number>();
    noSeq.forEach(n => inc(mult, `×${n}`));
    const uploads = new Map<string, number>();
    arr.forEach(d => inc(uploads, uploadStamp(d).slice(0, 16)));
    const mixed = [...shapesPerFp.values()].filter(s => s.size > 1).length;
    const [org, ym] = k.split('|');
    if (!orgNames.has(org)) {
      const o = await db.collection('organizations').doc(org).get();
      orgNames.set(org, String(o.data()?.name ?? '(이름없음)'));
    }
    const uniformK = mult.size === 1 ? ` → 전부 ${[...mult.keys()][0]} (정확히 배수)` : '';
    rows.push(`  ${org} [${orgNames.get(org)}] ${ym}: 문서 ${arr.length} / 고유(순번제외) ${noSeq.size} / 고유(순번포함) ${withSeq.size} ` +
      `| 초과 ${extraNoSeq}건(순번포함 ${extraWithSeq}) | 배수분포 ${JSON.stringify(dist(mult))}${uniformK} ` +
      `| 업로드 묶음(분 단위) ${uploads.size}개 ${JSON.stringify(dist(uploads))}${mixed ? ` | 형상 혼재 지문 ${mixed}` : ''}`);
  }
  rows.forEach(r => console.log(r));
  console.log(`\n중복 초과 문서 합계: 순번 제외 ${totalExtraNoSeq}건 / 순번 포함 ${totalExtraWithSeq}건 (기관×월 ${rows.length}곳)`);
  console.log('\n완료 (읽기 전용 — 어떤 문서도 수정하지 않았습니다)');
}

main().catch(e => { console.error(e); process.exit(1); });
