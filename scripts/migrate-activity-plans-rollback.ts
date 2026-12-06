/**
 * 롤백 자동화 스크립트 — activityPlans 마이그레이션 원복 스크립트
 *
 * ⚠️ 운영 데이터를 원복합니다. **기본은 DRY-RUN**이며, 실제 쓰기는 `--execute` 플래그가 있을 때만 수행합니다.
 *
 * 실행:
 *   GOOGLE_APPLICATION_CREDENTIALS=<sa.json> FIREBASE_PROJECT_ID=disability-after-school \
 *     npx tsx scripts/migrate-activity-plans-rollback.ts --file=backups/activity-plans-migration-<TAG>.json
 *
 *   또는 tag로 유추:
 *   ... npx tsx scripts/migrate-activity-plans-rollback.ts --tag=<TAG>
 *
 *   --file     백업 JSON 파일 경로
 *   --tag      마이그레이션 태그 (생략 시 --file 에서 파싱)
 *   --execute  실제 쓰기 및 삭제 수행. 없으면 드라이런.
 *   --dryrun   명시적 드라이런 지정 (기본값)
 */
import { initializeApp, applicationDefault } from 'firebase-admin/app';
import { getFirestore, Timestamp } from 'firebase-admin/firestore';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

function getArg(name: string): string | undefined {
  const prefix = `--${name}=`;
  const hit = process.argv.find(a => a.startsWith(prefix));
  return hit ? hit.slice(prefix.length) : undefined;
}
const hasFlag = (name: string) => process.argv.includes(`--${name}`);

const FILE_PATH = getArg('file');
const INPUT_TAG = getArg('tag');
const EXECUTE = hasFlag('execute');
const DRYRUN = hasFlag('dryrun') || !EXECUTE; // execute가 없거나 dryrun이 명시되면 드라이런

const PROJECT_ID = process.env.FIREBASE_PROJECT_ID;
if (!PROJECT_ID) throw new Error('FIREBASE_PROJECT_ID 환경변수가 설정되지 않았습니다.');

initializeApp({ projectId: PROJECT_ID, credential: applicationDefault() });
const db = getFirestore();

const BATCH_LIMIT = 450;

interface BackupPayload {
  tag: string;
  createdAt: string;
  deletedCommonDocs: Array<{
    orgId: string;
    sourceId: string;
    sourceData: Record<string, unknown>;
  }>;
}

/**
 * JSON 직렬화된 Timestamp 객체 ({ _seconds, _nanoseconds })를 Firestore Timestamp 인스턴스로 복원
 */
function restoreTimestamps(data: unknown): unknown {
  if (data === null || data === undefined) return data;

  if (typeof data === 'object') {
    const obj = data as Record<string, unknown>;
    if (typeof obj._seconds === 'number' && typeof obj._nanoseconds === 'number') {
      return new Timestamp(obj._seconds, obj._nanoseconds);
    }
    if (Array.isArray(data)) {
      return data.map(restoreTimestamps);
    }
    const result: Record<string, unknown> = {};
    for (const key of Object.keys(obj)) {
      result[key] = restoreTimestamps(obj[key]);
    }
    return result;
  }
  return data;
}

async function main() {
  console.log(`⏪ activityPlans 마이그레이션 롤백 스크립트`);
  console.log(`   모드: ${!DRYRUN ? '⚠ EXECUTE(실제 쓰기/삭제)' : 'DRY-RUN(쓰기/삭제 없음)'}`);

  // 1. 백업 파일 경로 결정 및 로드
  let resolvedFilePath = FILE_PATH;
  if (!resolvedFilePath) {
    if (!INPUT_TAG) {
      throw new Error('롤백하려면 --file 또는 --tag 인자가 필요합니다. (예: --file=backups/activity-plans-migration-migrate-20260608T112515.json 또는 --tag=migrate-20260608T112515)');
    }
    resolvedFilePath = join(process.cwd(), 'backups', `activity-plans-migration-${INPUT_TAG}.json`);
  }

  if (!existsSync(resolvedFilePath)) {
    throw new Error(`백업 파일을 찾을 수 없습니다: ${resolvedFilePath}`);
  }

  console.log(`📖 백업 파일 로드 중: ${resolvedFilePath}`);
  const rawData = readFileSync(resolvedFilePath, 'utf8');
  const backup: BackupPayload = JSON.parse(rawData);

  const tag = backup.tag;
  if (!tag) {
    throw new Error('백업 파일 내에 tag 정보가 존재하지 않습니다.');
  }
  console.log(`   백업 마이그레이션 태그: ${tag}`);
  console.log(`   백업 생성 일시: ${backup.createdAt}`);
  console.log(`   복원할 반 공통 문서 개수 (백업 대상): ${backup.deletedCommonDocs.length}건`);

  // 2. 삭제 대상(전개 생성된 이용자별 문서) 쿼리
  console.log(`🔍 Firestore에서 삭제 대상(migrationTag == '${tag}') 문서 조회 중...`);
  const querySnap = await db.collection('activityPlans').where('migrationTag', '==', tag).get();
  console.log(`   조회된 삭제 대상 문서 개수: ${querySnap.docs.length}건`);

  if (backup.deletedCommonDocs.length === 0 && querySnap.docs.length === 0) {
    console.log(`✅ 롤백할 내역이 없습니다. (복원 대상 0건, 삭제 대상 0건)`);
    return;
  }

  if (DRYRUN) {
    console.log(`\n📊 롤백 드라이런 요약:`);
    console.log(`   복원될 반 공통 문서: ${backup.deletedCommonDocs.length}건`);
    console.log(`   삭제될 이용자별 문서: ${querySnap.docs.length}건`);
    console.log(`\n✅ DRY-RUN 완료 — 변경 사항 없음. 실제 롤백하려면 --execute 를 추가하십시오.`);
    return;
  }

  // 3. 롤백 실행
  console.log(`\n🚀 롤백 실행 시작...`);
  
  let batch = db.batch();
  let opCount = 0;
  let restoredCount = 0;
  let deletedCount = 0;

  const flush = async () => {
    if (opCount > 0) {
      await batch.commit();
      batch = db.batch();
      opCount = 0;
    }
  };

  // 3-1. 원본 반 공통 문서 복원
  const col = db.collection('activityPlans');
  for (const doc of backup.deletedCommonDocs) {
    if (opCount >= BATCH_LIMIT) {
      await flush();
    }
    const restoredData = restoreTimestamps(doc.sourceData);
    batch.set(col.doc(doc.sourceId), restoredData);
    opCount++;
    restoredCount++;
  }

  // 3-2. 전개 생성된 문서 삭제
  for (const doc of querySnap.docs) {
    if (opCount >= BATCH_LIMIT) {
      await flush();
    }
    batch.delete(doc.ref);
    opCount++;
    deletedCount++;
  }

  await flush();

  console.log(`\n✅ 롤백 완료:`);
  console.log(`   원본 반 공통 문서 복원: ${restoredCount}건`);
  console.log(`   전개 생성된 이용자별 문서 삭제: ${deletedCount}건`);
}

main().catch(err => {
  console.error('❌ 롤백 실패:', err);
  process.exit(1);
});
