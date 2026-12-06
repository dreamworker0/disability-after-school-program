// 런타임 API 는 서브패스에서 — ESM 에서는 `firebase-admin` 의 default/네임스페이스 양쪽 모두
// `.firestore` 가 없다 (사유: scripts/migrate-template.ts 상단 주석).
import { initializeApp, applicationDefault } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { fileURLToPath } from 'url';
import { DEFAULT_ALLOTTED_HOURS } from '../src/constants/allottedHours';

// 실행 전 주의: 서비스 계정 키(serviceAccountKey.json) 환경 변수 설정 필요
// export GOOGLE_APPLICATION_CREDENTIALS="path/to/serviceAccountKey.json"

// ESM 에는 `require.main` 이 없다 — 예전 CJS 판별식은 ReferenceError 로 죽거나 항상 거짓이라
// 이 스크립트 본문이 아예 실행되지 않았다. import.meta.url 로 진입점을 판별한다.
const isMain = process.argv[1] && (
  process.argv[1] === fileURLToPath(import.meta.url) ||
  process.argv[1].endsWith('migrateLegacyData.ts')
);

if (isMain) {
  initializeApp({ credential: applicationDefault() });

  const db = getFirestore();

  async function migratePrograms() {
    const snap = await db.collection('programs').get();
    let updated = 0;
    const batch = db.batch();

    for (const doc of snap.docs) {
      const data = doc.data();
      let needsUpdate = false;

      if (data.midCategory === undefined) {
        data.midCategory = '';
        needsUpdate = true;
      }
      if (data.isActive === undefined) {
        data.isActive = true;
        needsUpdate = true;
      }

      if (needsUpdate) {
        batch.update(doc.ref, { 
          midCategory: data.midCategory,
          isActive: data.isActive
        });
        updated++;
      }
    }

    if (updated > 0) {
      await batch.commit();
      console.log(`Updated ${updated} legacy programs.`);
    } else {
      console.log('No legacy programs needed migration.');
    }
  }

  async function migrateBeneficiaries() {
    const snap = await db.collection('beneficiaries').get();
    let updated = 0;
    const batch = db.batch();

    for (const doc of snap.docs) {
      const data = doc.data();
      let needsUpdate = false;

      if (data.isActive === undefined) {
        data.isActive = true;
        needsUpdate = true;
      }
      if (!Array.isArray(data.assignedStaffUids)) {
        data.assignedStaffUids = [];
        needsUpdate = true;
      }
      
      // 배정시간이 문자열로 저장된 경우 숫자로 정규화한다.
      // 과거에는 132/176 union 을 강제했지만 방과후는 자유 입력이므로(ADR-0007),
      // 숫자로 못 읽는 값만 기본값으로 되돌린다.
      if (typeof data.allottedHours === 'string') {
        const parsed = Number(data.allottedHours);
        data.allottedHours = Number.isFinite(parsed) && parsed > 0 ? parsed : DEFAULT_ALLOTTED_HOURS;
        needsUpdate = true;
      }

      if (needsUpdate) {
        batch.update(doc.ref, { 
          isActive: data.isActive,
          assignedStaffUids: data.assignedStaffUids,
          allottedHours: data.allottedHours
        });
        updated++;
      }
    }

    if (updated > 0) {
      await batch.commit();
      console.log(`Updated ${updated} legacy beneficiaries.`);
    } else {
      console.log('No legacy beneficiaries needed migration.');
    }
  }

  async function runAll() {
    console.log('Starting data migration...');
    try {
      await migratePrograms();
      await migrateBeneficiaries();
      console.log('Migration completed successfully.');
    } catch (e) {
      console.error('Migration failed:', e);
    }
  }

  runAll();
}
