---
name: "data-migration-script"
description: "Firestore 스키마 변경·레거시 문서 일괄 변환 등 일회성 데이터 마이그레이션 스크립트를 작성할 때 사용하는 가이드. scripts/migrate-template.ts 복제가 1단계이며, 에뮬레이터 기본·드라이런 기본·프로덕션 2중 컨펌 절차를 강제한다"
---

# 데이터 마이그레이션 스크립트 스킬

Firestore 컬렉션의 필드가 바뀌었거나 레거시 문서를 새 형식으로 일괄 변환해야 할 때의 패턴이다. **맨바닥에서 새로 쓰지 않는다** — 이 저장소에는 안전장치가 이미 내장된 정본 템플릿이 있다.

> ⚠️ CommonJS `require` + `service-account.json` 하드코딩 방식의 구식 예제를 따라 하지 말 것. 스크립트는 **ESM(TS) + `applicationDefault()` 자격증명**으로 작성하고 `npx tsx`로 실행한다. 서비스 계정 키 파일을 저장소에 두지 않는다.

---

## 1. 시작점: `scripts/migrate-template.ts`를 복제한다

1. `scripts/migrate-template.ts`를 `scripts/migrate-{작업명}.ts`로 복사한다. **위치는 `scripts/`** (클라이언트 앱 번들에 절대 포함시키지 않는다).
2. 하단 `main()`의 예시 설정만 교체한다 — 템플릿의 `runMigration()` 엔진이 배치 청킹(기본 450건, Firestore 한도 500 미만)·드라이런 출력·실패 집계·배치 간 100ms 딜레이를 모두 처리하므로 손대지 않는다.

```typescript
await runMigration({
    collectionName: 'activityPlans',
    dryRun,                    // main()이 --run 플래그 유무로 결정 (기본 true)
    // (선택) 대상 축소 — 풀스캔 대신 필요한 문서만
    queryFilter: (ref) => ref.where('orgId', '==', targetOrgId),
    // (필수) 변환 로직 — null 반환 = 변경 불필요로 스킵 (멱등성 가드)
    transform: (docId, data) => {
        if (data.programCategory) return null;   // 이미 반영된 문서는 재실행해도 안전
        return { programCategory: '기타' };
    },
});
```

`transform`의 **null-스킵 멱등성 가드**는 필수다. 중단 후 재실행하거나 두 번 실행해도 결과가 같아야 한다.

## 2. 안전장치 흐름 (템플릿에 내장 — 제거 금지)

실행 환경과 쓰기 여부가 각각 이중으로 잠겨 있다:

| 단계 | 동작 | 조건 |
|---|---|---|
| ① 에뮬레이터 (기본) | `GOOGLE_APPLICATION_CREDENTIALS` 미설정 시 자동으로 `FIRESTORE_EMULATOR_HOST=127.0.0.1:8080`(demo-project) 연결 | 아무 설정 없이 실행하면 항상 여기 |
| ② 드라이런 (기본) | 변경 대상·내용을 출력만 하고 쓰기 없음 | `--run` 플래그가 없으면 항상 드라이런 |
| ③ 실제 쓰기 | `--run` 플래그로 LIVE RUN | 에뮬레이터에서 먼저 검증 |
| ④ 프로덕션 | `GOOGLE_APPLICATION_CREDENTIALS` + **`FIREBASE_MIGRATION_PROD_CONFIRM=YES`** 둘 다 필요. 없으면 즉시 차단(exit 1) | 2중 컨펌 |

```bash
# ① 에뮬레이터 드라이런 (기본)
npx tsx scripts/migrate-xxx.ts
# ③ 에뮬레이터 실제 쓰기
npx tsx scripts/migrate-xxx.ts --run
# ④ 프로덕션 (백업 먼저! npm run db-export)
GOOGLE_APPLICATION_CREDENTIALS=<sa.json> FIREBASE_MIGRATION_PROD_CONFIRM=YES \
  npx tsx scripts/migrate-xxx.ts --run
```

프로덕션 LIVE RUN 전에는 반드시 `npm run db-export`로 백업을 뜬다.

## 3. 대규모/파괴적 마이그레이션 — 3분할 실전 예

문서 삭제·구조 개편처럼 되돌리기 어려운 작업은 단일 스크립트가 아니라 **dryrun / execute / rollback 3분할**로 작성한다. 실전 예: `scripts/migrate-activity-plans-dryrun.ts` / `-execute.ts` / `-rollback.ts` (반 공통 문서 → 이용자별 fan-out).

execute 스크립트에서 배울 안전 설계 (파일 상단 주석 참고):

- **READ-ONLY 드라이런 분리**: dryrun 스크립트는 어떤 쓰기도 없이 영향 건수만 집계.
- **`--execute` 플래그 없으면 드라이런**: execute 스크립트조차 기본은 출력만.
- **소수 기관부터**: `--org=<orgId>`로 한 기관 검증 후 전체 적용.
- **원자성**: "생성 + 원본 삭제"는 같은 `WriteBatch`에 묶어 all-or-nothing.
- **로컬 백업**: 삭제 대상 원본을 실행 전에 JSON으로 저장.
- **추적 태그**: 생성 문서에 `migratedFrom`/`migrationTag`/`migratedAt`을 남겨 rollback 스크립트가 일괄 식별·삭제할 수 있게 한다.

## 4. 앱 코드와의 관계

- "필드 OOO을 XXX로 바꿔줘" 요청은 앱 코드 수정으로 끝나지 않는다 — **기존 데이터를 어떻게 갱신할지** 사용자에게 확인하고 이 스킬로 마이그레이션을 병행한다. 스키마 변경 자체는 [modify-firestore-schema](../modify-firestore-schema/SKILL.md) 참고.
- 마이그레이션 전환기 동안 앱의 Zod 스키마는 구/신 형식을 모두 받아야 한다 (`.nullish().catch()` 하위호환 — [advanced-zod-error-handling](../advanced-zod-error-handling/SKILL.md)).

## 5. 체크리스트

- [ ] `scripts/migrate-template.ts` 복제로 시작, 위치는 `scripts/`
- [ ] ESM + `applicationDefault()` — `require`/서비스 계정 키 파일 커밋 금지
- [ ] `transform`에 null-스킵 멱등성 가드
- [ ] 에뮬레이터 드라이런 → 에뮬레이터 `--run` → (소수 대상) 프로덕션 순서로 검증
- [ ] 프로덕션은 `FIREBASE_MIGRATION_PROD_CONFIRM=YES` 2중 컨펌 + `npm run db-export` 백업 선행
- [ ] 파괴적 작업은 dryrun/execute/rollback 3분할 + `migrationTag` 추적
