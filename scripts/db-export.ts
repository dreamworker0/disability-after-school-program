// 런타임 API 는 반드시 서브패스에서 가져온다 — 이 저장소는 ESM 이라
// `import admin from 'firebase-admin'` 의 default 에는 `.firestore`·`.apps`·`.credential` 이 없다
// (자세한 사유는 scripts/migrate-template.ts 상단 주석).
import { getApps, getApp, initializeApp, applicationDefault } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import * as fs from 'fs';
import * as path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Firebase Admin 초기화
// gcloud auth application-default login 이 되어 있거나
// GOOGLE_APPLICATION_CREDENTIALS 환경 변수가 필요합니다.
if (getApps().length === 0) {
  try {
    initializeApp({ credential: applicationDefault() });
  } catch (error) {
    console.error('❌ Firebase Admin 초기화 실패. GCP 인증(gcloud auth)을 확인하세요.', error);
    process.exit(1);
  }
}

// 백업이 엉뚱한 프로젝트를 향하면 "백업했다"는 착각만 남으므로, .firebaserc 와 대조한다.
{
  const rcPath = path.resolve(__dirname, '..', '.firebaserc');
  const expected = JSON.parse(fs.readFileSync(rcPath, 'utf8'))?.projects?.default as string | undefined;
  const actual = getApp().options.projectId
    ?? (getApp().options.credential as { projectId?: string } | undefined)?.projectId;
  if (expected && actual !== expected) {
    console.error(`\n🛑 [프로젝트 불일치] 자격증명이 이 저장소의 프로젝트를 가리키지 않습니다.`);
    console.error(`   .firebaserc 기대값 : ${expected}`);
    console.error(`   자격증명 실제 대상 : ${actual ?? '(확인 불가)'}`);
    console.error(`   GOOGLE_APPLICATION_CREDENTIALS = ${process.env.GOOGLE_APPLICATION_CREDENTIALS ?? '(미설정 — gcloud ADC 사용 중)'}\n`);
    process.exit(1);
  }
}

const db = getFirestore();

// 백업할 대상 컬렉션 목록 (조직 핵심 데이터 — 컬렉션명은 .agent/rules/coding-conventions.md §3.3 대조표 기준)
// 주의: 서브컬렉션(예: organizations/{id}/cityHoursSettings)은 이 스크립트가 내려받지 않는다.
const TARGET_COLLECTIONS = [
  'organizations',
  'users',
  'beneficiaries',
  'groups',
  'classMatchings',
  'programs',
  'activityPlans',
  'activityRecords',
  'voucherPayments'
];

async function exportCollection(collectionName: string, outputDir: string) {
  const snapshot = await db.collection(collectionName).get();
  const data: Record<string, unknown> = {};

  snapshot.forEach((doc) => {
    // Firestore Timestamp 등의 특수 타입 처리도 필요하다면 직렬화 처리를 추가할 수 있습니다.
    data[doc.id] = doc.data();
  });

  const filePath = path.join(outputDir, `${collectionName}.json`);
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf-8');
  console.log(`✅ [${collectionName}] ${snapshot.size}개의 문서를 추출했습니다.`);
}

async function main() {
  console.log('🔄 Firestore 데이터 백업 시작...');
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  const seedsDir = path.resolve(__dirname, '../seeds', timestamp);

  if (!fs.existsSync(seedsDir)) {
    fs.mkdirSync(seedsDir, { recursive: true });
  }

  for (const collection of TARGET_COLLECTIONS) {
    try {
      await exportCollection(collection, seedsDir);
    } catch (error) {
      console.error(`❌ [${collection}] 추출 중 오류 발생:`, error);
    }
  }

  console.log(`\n🎉 모든 백업이 완료되었습니다!\n백업 경로: ${seedsDir}`);
}

main().catch(console.error);
