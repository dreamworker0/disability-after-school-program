/**
 * 드라이런 스크립트 — activityPlans 반 공통 문서 → 이용자별 문서 fan-out 영향 분석
 *
 * ⚠️ 이 스크립트는 READ-ONLY 입니다. 어떤 쓰기/삭제도 하지 않고 "영향 건수"만 출력합니다.
 *    (구현계획서 §12 3단계: 백업 → [드라이런] → 소수 기관 검증 → 일괄 적용 — 의 두 번째 단계)
 *
 * 배경(§12):
 *   activityPlans 에는 두 모델이 혼재한다.
 *     · 이용자별 문서  : beneficiaryId 있음
 *     · 반 공통 문서    : beneficiaryId 없음 (과거 일괄/공통 입력 잔재)
 *   이 스크립트는 반 공통 문서를 "이용자별로 펼쳤을 때(fan-out)" 무슨 일이 일어나는지 미리 집계한다.
 *
 * fan-out 규칙(향후 실행 스크립트가 따를 규칙 — 여기서는 시뮬레이션만):
 *   반 공통 문서 1건(beneficiaryId 없음, group 있음)
 *     → (date의 yearMonth, group)에 classMatchings 로 배정된 이용자 각각에게 이용자별 문서 1건 생성
 *     → 원본 반 공통 문서는 삭제
 *   단, 같은 (date, beneficiaryId, timeSlot) 이용자별 문서가 이미 있으면 생성하지 않는다(덮어쓰기 금지 = 멱등성).
 *
 * 실행:
 *   GOOGLE_APPLICATION_CREDENTIALS=<service-account.json> FIREBASE_PROJECT_ID=<projectId> \
 *     npx tsx scripts/migrate-activity-plans-dryrun.ts [--org=<orgId>] [--month=YYYY-MM] [--samples=10]
 *
 *   --org      특정 기관만 분석 (소수 기관 검증 단계에서 사용). 생략 시 전체 기관.
 *   --month    특정 월(YYYY-MM)의 계획만 분석. 생략 시 전체 기간.
 *   --samples  고아(orphan) 문서 샘플 ID 출력 개수. 기본 10.
 */
import { initializeApp, applicationDefault } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';

// ─────────────────────────────────────────────────────────────
// 인자 파싱
// ─────────────────────────────────────────────────────────────
function getArg(name: string): string | undefined {
  const prefix = `--${name}=`;
  const hit = process.argv.find(a => a.startsWith(prefix));
  return hit ? hit.slice(prefix.length) : undefined;
}

const ONLY_ORG = getArg('org');
const ONLY_MONTH = getArg('month'); // 'YYYY-MM'
const SAMPLE_LIMIT = Number(getArg('samples') ?? '10');

const PROJECT_ID = process.env.FIREBASE_PROJECT_ID;
if (!PROJECT_ID) throw new Error('FIREBASE_PROJECT_ID 환경변수가 설정되지 않았습니다.');

initializeApp({
  projectId: PROJECT_ID,
  credential: applicationDefault(),
});
const db = getFirestore();

// ─────────────────────────────────────────────────────────────
// 키 헬퍼
// ─────────────────────────────────────────────────────────────
const yearMonthOf = (date: string): string => (date || '').slice(0, 7);
/** 이용자별 문서 중복 판정 키 (덮어쓰기 금지 기준) */
const userDocKey = (date: string, beneficiaryId: string, timeSlot: string): string =>
  `${date}|${beneficiaryId}|${timeSlot}`;
/** classMatchings 멤버십 키 */
const membershipKey = (yearMonth: string, group: string): string => `${yearMonth}|${group}`;

interface OrgReport {
  orgId: string;
  orgName: string;
  totalPlans: number;
  userDocs: number;          // beneficiaryId 있는 기존 이용자별 문서 수
  commonTotal: number;       // beneficiaryId 없는 반 공통 문서 수
  commonNoGroup: number;     // 반 공통인데 group 도 없음 → 펼칠 수 없음 (ORPHAN A)
  commonNoMatching: number;  // group 있으나 해당 (월,반) classMatchings 없음 → 펼칠 수 없음 (ORPHAN B)
  commonNoTimeSlot: number;  // 반 공통인데 timeSlot 없음 (참고용 경고)
  commonFanOutable: number;  // 정상적으로 펼칠 수 있는 반 공통 문서 수
  newUserDocs: number;       // 새로 생성될 이용자별 문서 수 (중복 제외)
  skippedExisting: number;   // (반공통×멤버) 중 이미 이용자별 문서가 있어 생략될 건수
  commonToDelete: number;    // fan-out 성공 후 삭제될 반 공통 문서 수 (= commonFanOutable)
  orphanGroupSamples: string[];
  orphanMatchingSamples: Array<{ id: string; date: string; group: string; yearMonth: string }>;
}

function emptyReport(orgId: string, orgName: string): OrgReport {
  return {
    orgId, orgName,
    totalPlans: 0, userDocs: 0, commonTotal: 0,
    commonNoGroup: 0, commonNoMatching: 0, commonNoTimeSlot: 0,
    commonFanOutable: 0, newUserDocs: 0, skippedExisting: 0, commonToDelete: 0,
    orphanGroupSamples: [], orphanMatchingSamples: [],
  };
}

async function analyzeOrg(orgId: string, orgName: string): Promise<OrgReport> {
  const r = emptyReport(orgId, orgName);

  // 1) 멤버십 맵: (yearMonth|group) → Set<beneficiaryId>
  const matchSnap = await db.collection('classMatchings').where('organizationId', '==', orgId).get();
  const membership = new Map<string, Set<string>>();
  matchSnap.docs.forEach(d => {
    const m = d.data();
    const ym = String(m.yearMonth || '');
    const grp = String(m.group || '');
    const ben = String(m.beneficiaryId || '');
    if (!ym || !grp || !ben) return;
    const key = membershipKey(ym, grp);
    if (!membership.has(key)) membership.set(key, new Set());
    membership.get(key)!.add(ben);
  });

  // 2) 활동계획 로드 (orgId 기준 — 월 필터는 메모리에서 적용해 인덱스 의존 제거)
  const planSnap = await db.collection('activityPlans').where('orgId', '==', orgId).get();
  const existingUserKeys = new Set<string>();
  const commonDocs: Array<{ id: string; date: string; group: string; timeSlot: string }> = [];

  planSnap.docs.forEach(d => {
    const data = d.data();
    const date = String(data.date || '');
    if (ONLY_MONTH && yearMonthOf(date) !== ONLY_MONTH) return;
    r.totalPlans++;

    const ben = data.beneficiaryId ? String(data.beneficiaryId) : '';
    const group = data.group ? String(data.group) : '';
    const timeSlot = data.timeSlot ? String(data.timeSlot) : '';

    if (ben) {
      r.userDocs++;
      existingUserKeys.add(userDocKey(date, ben, timeSlot));
    } else {
      r.commonTotal++;
      commonDocs.push({ id: d.id, date, group, timeSlot });
    }
  });

  // 3) 반 공통 문서별 fan-out 시뮬레이션
  for (const c of commonDocs) {
    if (!c.timeSlot) r.commonNoTimeSlot++;

    if (!c.group) {
      r.commonNoGroup++;
      if (r.orphanGroupSamples.length < SAMPLE_LIMIT) r.orphanGroupSamples.push(c.id);
      continue;
    }

    const ym = yearMonthOf(c.date);
    const members = membership.get(membershipKey(ym, c.group));
    if (!members || members.size === 0) {
      r.commonNoMatching++;
      if (r.orphanMatchingSamples.length < SAMPLE_LIMIT) {
        r.orphanMatchingSamples.push({ id: c.id, date: c.date, group: c.group, yearMonth: ym });
      }
      continue;
    }

    // 펼칠 수 있는 문서
    r.commonFanOutable++;
    r.commonToDelete++;
    for (const ben of members) {
      if (existingUserKeys.has(userDocKey(c.date, ben, c.timeSlot))) {
        r.skippedExisting++;
      } else {
        r.newUserDocs++;
      }
    }
  }

  return r;
}

function printOrgReport(r: OrgReport) {
  console.log(`\n──────────────────────────────────────────────`);
  console.log(`🏢 [${r.orgId}] ${r.orgName}`);
  console.log(`   전체 계획: ${r.totalPlans}건 (이용자별 ${r.userDocs} / 반 공통 ${r.commonTotal})`);
  if (r.commonTotal === 0) {
    console.log(`   ✅ 반 공통 문서 없음 — 마이그레이션 대상 아님`);
    return;
  }
  console.log(`   ▶ fan-out 가능 반 공통: ${r.commonFanOutable}건`);
  console.log(`     → 새로 생성될 이용자별 문서: ${r.newUserDocs}건`);
  console.log(`     → 이미 존재해 생략될 건수: ${r.skippedExisting}건`);
  console.log(`     → 삭제될 반 공통 문서: ${r.commonToDelete}건`);
  if (r.commonNoTimeSlot > 0) {
    console.log(`   ⚠ timeSlot 없는 반 공통: ${r.commonNoTimeSlot}건 (중복 판정 키가 약함 — 검토 필요)`);
  }
  if (r.commonNoGroup > 0) {
    console.log(`   ❗ ORPHAN-A group 없음(펼칠 수 없음): ${r.commonNoGroup}건`);
    console.log(`      샘플: ${r.orphanGroupSamples.join(', ')}`);
  }
  if (r.commonNoMatching > 0) {
    console.log(`   ❗ ORPHAN-B 해당 (월,반) classMatchings 없음(펼칠 수 없음): ${r.commonNoMatching}건`);
    r.orphanMatchingSamples.forEach(s =>
      console.log(`      · ${s.id}  date=${s.date} group=${s.group} (${s.yearMonth})`));
  }
}

async function main() {
  console.log('🔍 activityPlans fan-out 드라이런 (READ-ONLY — 쓰기/삭제 없음)');
  console.log(`   대상 기관: ${ONLY_ORG ?? '전체'} | 대상 월: ${ONLY_MONTH ?? '전체'} | 샘플: ${SAMPLE_LIMIT}`);

  const reports: OrgReport[] = [];

  if (ONLY_ORG) {
    const orgDoc = await db.collection('organizations').doc(ONLY_ORG).get();
    const name = orgDoc.exists ? String(orgDoc.data()?.name ?? '(이름없음)') : '(존재하지 않는 기관)';
    reports.push(await analyzeOrg(ONLY_ORG, name));
  } else {
    const orgsSnap = await db.collection('organizations').get();
    for (const orgDoc of orgsSnap.docs) {
      reports.push(await analyzeOrg(orgDoc.id, String(orgDoc.data()?.name ?? '(이름없음)')));
    }
  }

  reports.forEach(printOrgReport);

  // ── 총계 ──
  const sum = (k: keyof OrgReport) => reports.reduce((acc, r) => acc + (r[k] as number), 0);
  const orgsWithCommon = reports.filter(r => r.commonTotal > 0).length;
  const orphanTotal = sum('commonNoGroup') + sum('commonNoMatching');

  console.log(`\n══════════════════════════════════════════════`);
  console.log(`📊 총계`);
  console.log(`   분석 기관: ${reports.length}개 (반 공통 보유: ${orgsWithCommon}개)`);
  console.log(`   반 공통 문서 합계: ${sum('commonTotal')}건`);
  console.log(`   ├─ fan-out 가능: ${sum('commonFanOutable')}건 → 삭제 예정 ${sum('commonToDelete')}건`);
  console.log(`   └─ 고아(펼칠 수 없음): ${orphanTotal}건 (group없음 ${sum('commonNoGroup')} + 매칭없음 ${sum('commonNoMatching')})`);
  console.log(`   생성될 이용자별 문서: ${sum('newUserDocs')}건 (이미 존재해 생략 ${sum('skippedExisting')}건)`);
  if (sum('commonNoTimeSlot') > 0) {
    console.log(`   ⚠ timeSlot 없는 반 공통: ${sum('commonNoTimeSlot')}건`);
  }
  console.log(`\n💡 다음 단계 판단 기준`);
  console.log(`   · 고아(orphan) 문서가 0건이 아니면, 실행 전 처리 정책을 먼저 결정해야 합니다`);
  console.log(`     (자동 삭제 금지 — 수동 검토/보존 권장).`);
  console.log(`   · "생성 = 0, 생략 = 다수"라면 이미 이용자별로 충분히 덮여 있다는 뜻 → 안전.`);
  console.log(`   · 신규 데이터가 모두 이용자별로 쌓이는지 확인하려면: 최근 월로 --month 지정 후`);
  console.log(`     반 공통 문서 합계가 0인지 검증하세요(선행조건).`);
  console.log(`\n✅ 드라이런 완료 — 어떤 데이터도 변경되지 않았습니다.`);
}

main().catch(err => {
  console.error('❌ 드라이런 실패:', err);
  process.exit(1);
});
