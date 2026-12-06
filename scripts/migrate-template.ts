import type admin from 'firebase-admin';
import { getApps, initializeApp, applicationDefault } from 'firebase-admin/app';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import dotenv from 'dotenv';

dotenv.config();

// ⚠️ 런타임 API 는 반드시 `firebase-admin/app`·`firebase-admin/firestore` 서브패스에서 가져온다.
// 이 저장소는 ESM(`"type": "module"`)이라 `import admin from 'firebase-admin'` 의 default 에는
// `.firestore`·`.apps`·`.credential` 이 **존재하지 않는다**(app 네임스페이스만 노출됨).
// 과거 이 파일이 `admin.firestore()` 를 호출해 모든 마이그레이션이 즉시
// `TypeError: admin.firestore is not a function` 으로 죽었다. 기본 임포트는 타입 전용으로만 쓴다.

// ==========================================
// 1. Firebase Admin 초기화 및 환경변수 안전 가드
// ==========================================
const isProduction = !!process.env.GOOGLE_APPLICATION_CREDENTIALS;

if (getApps().length === 0) {
    try {
        if (!isProduction) {
            // 로컬 에뮬레이터 환경 접속
            process.env.FIRESTORE_EMULATOR_HOST = '127.0.0.1:8080';
            initializeApp({ projectId: 'demo-project' });
            console.log('ℹ️ 로컬 에뮬레이터에 연결되었습니다 (demo-project).');
        } else {
            // 실제 운영(Production) 환경 접속 시 2중 안전 장치 검증
            const isConfirmed = process.env.FIREBASE_MIGRATION_PROD_CONFIRM === 'YES';
            if (!isConfirmed) {
                console.error('\n🛑 [보안 경고] 실제 운영(Production) 데이터베이스 마이그레이션이 감지되었습니다!');
                console.error('   실제 마이그레이션을 실행하려면 반드시 아래의 환경변수를 함께 전달하여 2차 컨펌을 해야 합니다.');
                console.error('   👉 FIREBASE_MIGRATION_PROD_CONFIRM=YES\n');
                console.error('   ❌ 스크립트 실행이 즉시 차단되었습니다.\n');
                process.exit(1);
            }

            initializeApp({ credential: applicationDefault() });
            console.log('⚠️ [경고] 실제 운영(Production) 데이터베이스에 직접 연결되었습니다!');
        }
    } catch (error) {
        console.error('❌ Firebase Admin 초기화 실패:', error);
        process.exit(1);
    }
}

const db = getFirestore();

// ==========================================
// 2. 범용 마이그레이션 인터페이스 및 실행 엔진 정의
// ==========================================

export interface MigrationConfig<T = admin.firestore.DocumentData, R = admin.firestore.UpdateData> {
    collectionName: string;                                           // 마이그레이션 대상 Firestore 컬렉션
    batchSize?: number;                                               // 1회 배치 Chunking 단위 (Firestore 한도 500개 미만인 450 권장)
    dryRun: boolean;                                                 // 시뮬레이션 모드 여부
    queryFilter?: (ref: admin.firestore.CollectionReference) => admin.firestore.Query; // 특정 문서만 스캔하고 싶을 때 쓰는 쿼리 필터 (선택)
    transform: (docId: string, data: T) => R | null;                 // 실제 데이터 가공 콜백 (null을 반환하면 변경 불필요로 판별해 스킵됨)
}

/**
 * 범용 안전 마이그레이션 실행 헬퍼 함수
 */
export async function runMigration<T, R>({
    collectionName,
    batchSize = 450,
    dryRun = true,
    queryFilter,
    transform
}: MigrationConfig<T, R>) {
    console.log(`\n==================================================`);
    console.log(`🔄 마이그레이션 시작: [${collectionName}] 컬렉션`);
    console.log(`🔒 모드: ${dryRun ? '🔍 Dry-Run (가상 시뮬레이션 - DB 변경 없음)' : '⚡ LIVE RUN (실제 DB 반영)'}`);
    console.log(`==================================================\n`);

    const colRef = db.collection(collectionName);
    const query = queryFilter ? queryFilter(colRef) : colRef;

    console.log('⏳ 데이터를 조회하는 중...');
    const snapshot = await query.get();

    if (snapshot.empty) {
        console.log('ℹ️ 마이그레이션 대상 문서가 존재하지 않습니다.');
        return;
    }

    console.log(`📊 전체 조회된 문서 수: ${snapshot.size}건`);

    const targets: { docId: string; updateData: R; docName?: string }[] = [];
    let skipCount = 0;

    // 1단계: 변환 대상 판별 및 메모리 가상 가공
    console.log('🔍 데이터 변환 적합성 및 Dry-Run 스캔 중...');
    for (const docSnapshot of snapshot.docs) {
        const data = docSnapshot.data() as T;
        const docId = docSnapshot.id;
        
        // 디버깅 및 로깅을 위해 이름이 있으면 추출
        const docDataAny = docSnapshot.data() as { name?: string; title?: string };
        const docName = docDataAny?.name || docDataAny?.title || undefined;

        try {
            const updateData = transform(docId, data);
            
            if (updateData === null) {
                // 스킵 조건 만족
                skipCount++;
                continue;
            }

            targets.push({ docId, updateData, docName });
            
            if (dryRun) {
                console.log(`[Dry-Run] ID: ${docId}${docName ? ` (${docName})` : ''} => 가상 변경 적용:`, updateData);
            }
        } catch (transformError) {
            console.error(`❌ ID: ${docId} transform 중 오류 발생 (스킵됨):`, transformError);
            skipCount++;
        }
    }

    console.log(`\n──────────────────────────────────────────────────`);
    console.log(`📌 가상 처리 요약:`);
    console.log(`  - 가공 대상 문서: ${targets.length}건`);
    console.log(`  - 변환 제외(스킵): ${skipCount}건`);
    console.log(`──────────────────────────────────────────────────\n`);

    if (targets.length === 0) {
        console.log('ℹ️ 실제로 변경할 대상 문서가 없습니다. 마이그레이션을 종료합니다.');
        return;
    }

    if (dryRun) {
        console.log('💡 Dry-Run 시뮬레이션이 완료되었습니다. 실제 변경이 일어나지 않았습니다.');
        console.log('   실제 데이터베이스에 변경을 적용하려면 CLI 인자에 `--run`을 붙이거나 dryRun: false로 실행하세요.');
        return;
    }

    // 2단계: LIVE RUN 실제 배치 적용 (자동 청킹)
    console.log(`⚡ LIVE RUN 개시: ${targets.length}건 배치 업데이트 실행...`);
    
    let successCount = 0;
    let failCount = 0;
    const failedDocs: string[] = [];

    const totalChunks = Math.ceil(targets.length / batchSize);

    for (let i = 0; i < targets.length; i += batchSize) {
        const chunk = targets.slice(i, i + batchSize);
        const batch = db.batch();
        const currentChunkIdx = Math.floor(i / batchSize) + 1;

        console.log(`\n📦 [Batch ${currentChunkIdx}/${totalChunks}] ${chunk.length}건 커밋 준비 중...`);

        chunk.forEach(item => {
            const docRef = colRef.doc(item.docId);
            batch.update(docRef, item.updateData as admin.firestore.UpdateData);
        });

        try {
            await batch.commit();
            console.log(`✅ [Batch ${currentChunkIdx}/${totalChunks}] 성공적으로 커밋되었습니다.`);
            successCount += chunk.length;
        } catch (commitError) {
            console.error(`❌ [Batch ${currentChunkIdx}/${totalChunks}] 커밋 실패:`, commitError);
            failCount += chunk.length;
            chunk.forEach(item => failedDocs.push(item.docId));
        }

        // API Rate Limit 방지를 위해 각 배치 슬롯 커밋 사이에 100ms 딜레이 부여
        if (currentChunkIdx < totalChunks) {
            await new Promise(resolve => setTimeout(resolve, 100));
        }
    }

    console.log('\n==================================================');
    console.log('🎉 마이그레이션 작업이 완료되었습니다.');
    console.log(`- 가공 대상: ${targets.length}건`);
    console.log(`- 성공 건수: ${successCount}건`);
    console.log(`- 실패 건수: ${failCount}건`);
    if (failedDocs.length > 0) {
        console.log(`- 실패한 문서 ID 목록:`, failedDocs);
    }
    console.log('==================================================\n');
}

// ==========================================
// 3. 예제 설정 및 실행 블록 (커스터마이징 가능)
// ==========================================

async function main() {
    // CLI 인자에 '--run'이 있으면 dryRun 해제
    const args = process.argv.slice(2);
    const hasRunFlag = args.includes('--run');
    const dryRun = !hasRunFlag;

    /**
     * [예시 마이그레이션 정의]
     * - 대상: 'beneficiaries' (당사자/이용자)
     * - 변경: 활성 상태(`isActive: true`)인 당사자 중 'adminMemo' 필드가 없는 당사자에게 기본 메모 추가
     */
    await runMigration<
        { isActive?: boolean; name?: string; adminMemo?: string },
        { adminMemo: string; updatedAt: admin.firestore.FieldValue }
    >({
        collectionName: 'beneficiaries',
        dryRun: dryRun,
        batchSize: 450,
        // (선택) 쿼리 필터: isActive가 true인 문서만 효율적으로 스캔
        queryFilter: (ref) => ref.where('isActive', '==', true),
        // (필수) 개별 데이터 가공 로직
        transform: (docId, data) => {
            // 멱등성 가드: 이미 adminMemo 필드가 존재하는 경우 null 반환하여 스킵
            if (data.adminMemo !== undefined && data.adminMemo !== null) {
                return null; 
            }

            // 마이그레이션 적용 대상: Zod 데이터 타입에 맞게 UpdateData 객체 반환
            return {
                adminMemo: '최초 일괄 안전 데이터 보정 대상 (자동 생성)',
                updatedAt: FieldValue.serverTimestamp()
            };
        }
    });
}

import { fileURLToPath } from 'url';

// CLI 실행 블록 (ES 모듈 호환)
const isMain = process.argv[1] && (
    process.argv[1] === fileURLToPath(import.meta.url) || 
    process.argv[1].endsWith('migrate-template.ts')
);

if (isMain) {
    main().catch((error) => {
        console.error('❌ 마이그레이션 템플릿 실행 실패:', error);
        process.exit(1);
    });
}
