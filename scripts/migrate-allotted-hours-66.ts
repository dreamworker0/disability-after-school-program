/**
 * migrate-allotted-hours-66 — 월 배정시간 132(활동지원 기준) → 66(방과후활동서비스 기준) 소급 전환
 *
 * 배경: 이 앱은 활동지원 기록관리에서 출발해 방과후활동서비스로 전환됐다. 당사자 등록 폼이
 * 132/176 고정 select 였던 탓에 기존 당사자가 전부 132시간으로 저장돼 있다. 방과후는 월 66시간
 * 단일 기준이므로 문서 필드와 **과거 이력 전체**를 66으로 되돌린다(신규 앱이라 소급이 안전하다).
 *
 * 소급 범위: `beneficiaries/{id}.allottedHours` + `history[].allottedHours` 의 132·176 값만.
 * 이미 66 등 다른 값이면 건드리지 않는다(멱등성 가드 → transform 이 null 반환).
 *
 * 실행 (scripts/migrate-template.ts 의 안전장치를 그대로 사용):
 *   npx tsx scripts/migrate-allotted-hours-66.ts            # ① 에뮬레이터 드라이런
 *   npx tsx scripts/migrate-allotted-hours-66.ts --run      # ② 에뮬레이터 실제 쓰기
 *   GOOGLE_APPLICATION_CREDENTIALS=<sa.json> FIREBASE_MIGRATION_PROD_CONFIRM=YES \
 *     npx tsx scripts/migrate-allotted-hours-66.ts --run    # ③ 프로덕션 (npm run db-export 백업 선행!)
 *
 * `--hours=<n>` 으로 목표 시간을 바꿀 수 있다(기본 66).
 */
// 런타임 API 는 서브패스에서 — 기본 임포트는 타입 전용이다(사유는 migrate-template.ts 상단 주석).
import type admin from 'firebase-admin';
import { getApp } from 'firebase-admin/app';
import { FieldValue } from 'firebase-admin/firestore';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { runMigration } from './migrate-template';

/** 활동지원 서식에서 넘어온 값들 — 이 값일 때만 전환 대상으로 본다. */
const LEGACY_HOURS = [132, 176];

/**
 * 프로덕션 모드일 때 자격증명이 **이 프로젝트**를 가리키는지 검증한다.
 *
 * migrate-template 의 2중 컨펌(`FIREBASE_MIGRATION_PROD_CONFIRM=YES`)은 "쓸 의도가 있는가"만 묻고
 * "어느 DB에 쓰는가"는 묻지 않는다. 개발 머신에 다른 프로젝트의 서비스 계정이
 * `GOOGLE_APPLICATION_CREDENTIALS` 로 걸려 있으면 그대로 **엉뚱한 프로덕션 Firestore** 에
 * 배정시간을 덮어쓰게 된다(실제로 이 저장소 작업 중 다른 프로젝트 키가 걸려 있는 상태를 발견했다).
 */
function assertTargetProject() {
    if (!process.env.GOOGLE_APPLICATION_CREDENTIALS) return; // 에뮬레이터 모드는 검증 불필요

    const rcPath = path.resolve(process.cwd(), '.firebaserc');
    const expected = JSON.parse(fs.readFileSync(rcPath, 'utf8'))?.projects?.default as string | undefined;
    const actual = getApp().options.projectId
        ?? (getApp().options.credential as { projectId?: string } | undefined)?.projectId;

    if (!expected) {
        console.error('❌ .firebaserc 에서 기본 프로젝트를 읽지 못했습니다. 중단합니다.');
        process.exit(1);
    }
    if (actual !== expected) {
        console.error(`\n🛑 [프로젝트 불일치] 자격증명이 이 저장소의 프로젝트를 가리키지 않습니다.`);
        console.error(`   .firebaserc 기대값 : ${expected}`);
        console.error(`   자격증명 실제 대상 : ${actual ?? '(확인 불가)'}`);
        console.error(`   GOOGLE_APPLICATION_CREDENTIALS = ${process.env.GOOGLE_APPLICATION_CREDENTIALS}`);
        console.error(`\n   ❌ 다른 프로젝트의 데이터를 덮어쓸 위험이 있어 즉시 차단했습니다.\n`);
        process.exit(1);
    }
    console.log(`🔐 프로젝트 확인 완료: ${actual}`);
}

interface HistoryEntry {
    appliedYearMonth?: string;
    allottedHours?: number;
    [key: string]: unknown;
}

interface BeneficiaryDoc {
    name?: string;
    allottedHours?: number;
    history?: HistoryEntry[];
}

interface UpdatePayload {
    allottedHours?: number;
    history?: HistoryEntry[];
    updatedAt: admin.firestore.FieldValue;
}

async function main() {
    assertTargetProject();

    const args = process.argv.slice(2);
    const dryRun = !args.includes('--run');

    const hoursArg = args.find(a => a.startsWith('--hours='));
    const targetHours = hoursArg ? Number(hoursArg.split('=')[1]) : 66;
    if (!Number.isFinite(targetHours) || targetHours <= 0) {
        console.error(`❌ --hours 값이 올바르지 않습니다: ${hoursArg}`);
        process.exit(1);
    }

    console.log(`🎯 목표 배정시간: ${targetHours}시간 / 월 (전환 대상 값: ${LEGACY_HOURS.join(', ')})`);

    await runMigration<BeneficiaryDoc, UpdatePayload>({
        collectionName: 'beneficiaries',
        dryRun,
        batchSize: 450,
        transform: (_docId, data) => {
            const update: UpdatePayload = { updatedAt: FieldValue.serverTimestamp() };
            let changed = false;

            // 1) 문서 필드
            if (typeof data.allottedHours === 'number' && LEGACY_HOURS.includes(data.allottedHours)) {
                update.allottedHours = targetHours;
                changed = true;
            }

            // 2) 이력 배열 — 과거 월까지 전부 소급한다.
            //    (기록지가 월별 이력을 읽으므로 여기를 안 바꾸면 지난 달 출력물이 132로 남는다)
            if (Array.isArray(data.history)) {
                let historyChanged = false;
                const nextHistory = data.history.map(h => {
                    if (typeof h?.allottedHours === 'number' && LEGACY_HOURS.includes(h.allottedHours)) {
                        historyChanged = true;
                        return { ...h, allottedHours: targetHours };
                    }
                    return h;
                });
                if (historyChanged) {
                    update.history = nextHistory;
                    changed = true;
                }
            }

            // 멱등성 가드: 바꿀 게 없으면 스킵
            return changed ? update : null;
        },
    });
}

const isMain = process.argv[1] && (
    process.argv[1] === fileURLToPath(import.meta.url) ||
    process.argv[1].endsWith('migrate-allotted-hours-66.ts')
);

if (isMain) {
    main().catch((error) => {
        console.error('❌ 배정시간 마이그레이션 실행 실패:', error);
        process.exit(1);
    });
}
