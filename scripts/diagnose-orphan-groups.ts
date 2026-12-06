/**
 * 진단 스크립트(READ-ONLY) — fan-out 고아(orphan) 반 공통 문서의 그룹 정체 파악
 *
 * 드라이런에서 "해당 (월,반) classMatchings 없음(ORPHAN-B)"으로 분류된 반 공통 문서들이
 * 왜 매칭이 없는지(반이 사라졌는지/이름이 바뀌었는지/이용자명인지)를 조사한다. 쓰기 없음.
 *
 * 실행:
 *   GOOGLE_APPLICATION_CREDENTIALS=<sa.json> FIREBASE_PROJECT_ID=disability-after-school \
 *     npx tsx scripts/diagnose-orphan-groups.ts [--org=<orgId>]
 */
import { initializeApp, applicationDefault } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';

function getArg(name: string): string | undefined {
  const hit = process.argv.find(a => a.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : undefined;
}
const ONLY_ORG = getArg('org');

const PROJECT_ID = process.env.FIREBASE_PROJECT_ID;
if (!PROJECT_ID) throw new Error('FIREBASE_PROJECT_ID 환경변수가 설정되지 않았습니다.');
initializeApp({ projectId: PROJECT_ID, credential: applicationDefault() });
const db = getFirestore();

const ymOf = (d: string) => (d || '').slice(0, 7);

async function diagnoseOrg(orgId: string, orgName: string) {
  // classMatchings: group → Set<yearMonth>, 그리고 (ym|group) 존재 집합
  const matchSnap = await db.collection('classMatchings').where('organizationId', '==', orgId).get();
  const groupMonths = new Map<string, Set<string>>();    // group → 매칭이 존재하는 월들
  const ymGroup = new Set<string>();                     // 'ym|group'
  matchSnap.docs.forEach(d => {
    const m = d.data();
    const grp = String(m.group || ''), ym = String(m.yearMonth || '');
    if (!grp || !ym) return;
    if (!groupMonths.has(grp)) groupMonths.set(grp, new Set());
    groupMonths.get(grp)!.add(ym);
    ymGroup.add(`${ym}|${grp}`);
  });

  // organizations: 현재 반 목록 + 이력
  const orgDoc = await db.collection('organizations').doc(orgId).get();
  const orgData = orgDoc.data() ?? {};
  const currentGroups: string[] = Array.isArray(orgData.beneficiaryGroups) ? orgData.beneficiaryGroups : [];
  const groupHistory: Array<{ yearMonth: string; groups: string[] }> = Array.isArray(orgData.groupHistory) ? orgData.groupHistory : [];

  // 이용자 이름 집합 (그룹명이 이용자명인지 확인용)
  const benSnap = await db.collection('beneficiaries').where('orgId', '==', orgId).get();
  const benNames = new Set(benSnap.docs.map(d => String(d.data().name || '')).filter(Boolean));

  // 활동계획: 반 공통(beneficiaryId 없음) 중 (ym|group) 매칭이 없는 고아 수집
  const planSnap = await db.collection('activityPlans').where('orgId', '==', orgId).get();
  // (group|ym) → { count, programs:Set, timeSlots:Set }
  const orphanAgg = new Map<string, { count: number; programs: Set<string>; timeSlots: Set<string> }>();
  planSnap.docs.forEach(d => {
    const data = d.data();
    if (data.beneficiaryId) return; // 이용자별 문서 제외
    const group = data.group ? String(data.group) : '';
    if (!group) return; // ORPHAN-A는 여기서 다루지 않음
    const ym = ymOf(String(data.date || ''));
    if (ymGroup.has(`${ym}|${group}`)) return; // 매칭 있음 → 고아 아님
    const key = `${group}|${ym}`;
    if (!orphanAgg.has(key)) orphanAgg.set(key, { count: 0, programs: new Set(), timeSlots: new Set() });
    const agg = orphanAgg.get(key)!;
    agg.count++;
    if (data.program) agg.programs.add(String(data.program));
    if (data.timeSlot) agg.timeSlots.add(String(data.timeSlot));
  });

  console.log(`\n──────────────────────────────────────────────`);
  console.log(`🏢 [${orgId}] ${orgName}`);
  console.log(`   현재 반 목록(beneficiaryGroups): [${currentGroups.join(', ')}]`);
  if (orphanAgg.size === 0) { console.log(`   ✅ 고아 그룹 없음`); return; }

  for (const [key, agg] of [...orphanAgg.entries()].sort()) {
    const [group, ym] = key.split('|');
    const matchedMonths = [...(groupMonths.get(group) ?? [])].sort();
    const inCurrent = currentGroups.includes(group);
    const histForYm = groupHistory.find(h => h.yearMonth === ym);
    const inHistThatYm = histForYm ? histForYm.groups.includes(group) : null;
    const isBenName = benNames.has(group);

    console.log(`\n   ❗ 고아 그룹 "${group}" / ${ym} — ${agg.count}건`);
    console.log(`      · 이 그룹의 classMatchings 존재 월: ${matchedMonths.length ? matchedMonths.join(', ') : '(전혀 없음)'}`);
    console.log(`      · 현재 반 목록에 포함: ${inCurrent ? '예' : '아니오'}`);
    console.log(`      · ${ym} groupHistory에 포함: ${inHistForYmLabel(histForYm, inHistThatYm)}`);
    console.log(`      · 이용자 이름과 일치: ${isBenName ? '⚠ 예 (이용자명을 반명으로 쓴 듯)' : '아니오'}`);
    console.log(`      · 프로그램: [${[...agg.programs].slice(0, 5).join(', ')}${agg.programs.size > 5 ? ' …' : ''}]`);
    console.log(`      · 시간대: [${[...agg.timeSlots].join(', ')}]`);
    console.log(`      → 추정: ${inferCause(matchedMonths, ym, inCurrent, isBenName)}`);
  }
}

function inHistForYmLabel(hist: { groups: string[] } | undefined, included: boolean | null): string {
  if (!hist) return '해당 월 이력 없음';
  return included ? '예' : '아니오';
}

function inferCause(matchedMonths: string[], ym: string, inCurrent: boolean, isBenName: boolean): string {
  if (isBenName) return '이용자 이름을 반명으로 잘못 입력한 계획일 가능성 → 수동 확인 권장';
  if (matchedMonths.length === 0 && !inCurrent) return '실존하지 않는 반(테스트/오타/삭제된 반)일 가능성 → 검토 후 삭제 후보';
  if (matchedMonths.length > 0 && !matchedMonths.includes(ym)) return `다른 달(${matchedMonths.join(',')})엔 반이 있으나 ${ym}엔 배정 없음 → 해당 월 반편성 누락`;
  if (inCurrent) return '현재 반 목록엔 있으나 이 달 배정(classMatchings)이 없음 → 반편성 미완료';
  return '원인 불명 → 수동 확인';
}

async function main() {
  console.log('🔬 고아 반 공통 그룹 진단 (READ-ONLY)');
  if (ONLY_ORG) {
    const od = await db.collection('organizations').doc(ONLY_ORG).get();
    await diagnoseOrg(ONLY_ORG, od.exists ? String(od.data()?.name ?? '') : '(없음)');
  } else {
    const orgsSnap = await db.collection('organizations').get();
    for (const od of orgsSnap.docs) await diagnoseOrg(od.id, String(od.data()?.name ?? ''));
  }
  console.log(`\n✅ 진단 완료 — 변경 없음.`);
}

main().catch(err => { console.error('❌ 진단 실패:', err); process.exit(1); });
