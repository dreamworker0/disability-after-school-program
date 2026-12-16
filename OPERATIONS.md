# 🛠️ 운영 가이드 (OPERATIONS)

> 슈퍼관리자 및 운영 담당자를 위한 서비스 운영 매뉴얼
>
> 이 문서의 스케줄·함수명·환경변수는 `functions/src/` 코드를 근거로 한다.
> 코드와 어긋난 내용을 발견하면 문서를 코드에 맞춰 고친다 (검증 근거가 없는 항목은 적지 않는다).

---

## 1. 일상 운영 체크리스트

### 매일 확인

| 항목 | 확인 방법 | 정상 기준 |
|------|----------|----------|
| Functions 에러 | `npm run health` 또는 Firebase Console → Functions → 로그 | ERROR 0건 |
| Sentry 에러 | [Sentry 대시보드](https://sentry.io) | 새 이슈 없음 |

### 주간 확인

| 항목 | 확인 방법 |
|------|----------|
| Firestore 백업 | Cloud Storage → `backups/firestore/YYYY-MM-DD/` — 매주 일요일 03:00 KST 실행이므로 주초에 최신 일요일 폴더 존재 확인 |
| Dependabot 알림 | GitHub → Security → Dependabot alerts |
| npm 보안 감사 | `npm run audit` |
| Functions 사용량 | Firebase Console → Functions → 사용량 탭 |
| Firestore 읽기/쓰기 | Firebase Console → Firestore → Usage 탭 |

---

## 2. 기관 관리 절차

### 2.1 기관 신청 승인

```
1. 슈퍼관리자 로그인 → 기관 신청 관리
2. "대기 중" 탭에서 신청 확인
3. AI 검증 결과 확인:
   - ✅ aiVerified: true → 이미 자동 승인됨
   - ⚠️ aiVerified: false → 수동 검토 필요
     → 고유번호증 사본 이미지 확인
     → 기관명 일치 여부, 문서 유형 확인
4. "승인" 클릭 → 초대 코드 자동 생성 + 이메일 발송
5. 이메일 발송 실패 시 → 수동으로 초대 코드 전달
```

### 2.2 기관 삭제

```
1. 기관 관리 → 대상 기관 → "삭제" 클릭
2. soft delete 적용 (status: 'deleted')
3. 소속 직원은 즉시 로그인 불가 (실시간 감지)
4. 30일 이내: "삭제된 기관" 탭에서 복구 가능
5. 30일 경과: autoPurgeOrgs 함수가 자동 영구 삭제 (매주 일요일 04:00 KST 실행)
```

### 2.3 기관 복구

```
1. 기관 관리 → "삭제된 기관" 탭
2. 대상 기관 → "복구" 클릭
3. status가 'approved'로 복원
4. 소속 직원이 다시 로그인 가능
```

---

## 3. 장애 대응

### 3.1 Cloud Functions 에러 발생 시

```bash
# 최근 에러 로그 조회
npm run health

# 또는 Firebase CLI로 직접 확인 (예: OCR 함수만)
firebase functions:log --only ocrDocument
```

**자주 발생하는 에러:**

| 에러 | 원인 | 조치 |
|------|------|------|
| `Claude(...) 사용 불가 → Gemini 로 대체` | Claude 호출 실패(장애·한도·키 오류). 기능은 Gemini 로 계속 동작 | 계속 반복되면 Anthropic Console → 사용량·결제 한도·키 상태 확인. `console.error` 로 찍히면 키/권한 문제 |
| `Gemini API quota exceeded` | Claude 실패 후 대체 경로까지 한도 초과 (ocrDocument·askAI 등) | Google Cloud Console → API 할당량 확인/증가 |
| `messaging/registration-token-not-registered` | FCM 토큰 만료 | 자동 삭제됨 (조치 불필요, `functions/src/utils/sendNotification.ts`) |
| `GMAIL_USER 또는 GMAIL_APP_PASSWORD 환경변수가 설정되지 않았습니다` | `functions/.env`의 `GMAIL_USER` 누락 또는 호출 함수의 `secrets: [GMAIL_APP_PASSWORD]` 미선언 | `functions/src/utils/secretParams.ts` 주석 참고 → 수정 후 `firebase deploy --only functions` |

### 3.2 외부 API 장애 시

| API | 영향 | 대응 |
|-----|------|------|
| 공휴일 API (공공데이터 포털) | 신규/임시 공휴일 미반영 — 클라이언트는 Firestore 캐시(`system/holidays`)만 읽으므로 기존 데이터는 유지 | `syncHolidaysScheduled`(매일 10:30 KST) 재시도를 기다리거나(급하면 `gcloud scheduler jobs run firebase-schedule-syncHolidaysScheduled-asia-northeast3 --location asia-northeast3` 로 즉시 실행) `system/holidays` 문서에 수동 입력 |

**공휴일 동기화(`syncHolidaysScheduled`) 진단**

`N년 공휴일 API 호출 실패` 로그의 `portalCode`·`error` 필드에 포털이 준 실제 원인이 담긴다.

| portalCode | 의미 | 조치 |
|---|---|---|
| `30` (`SERVICE_KEY_IS_NOT_REGISTERED_ERROR`) | 인증키 미등록/오타, 또는 Decoding 키를 그대로 넣어 `+`가 깨진 경우 | `functions/.env`의 `HOLIDAY_API_KEY` 재확인 후 `firebase deploy --only functions`. 키는 Encoding/Decoding 어느 쪽이든 코드가 정규화한다 |
| `22` (`LIMITED_NUMBER_OF_SERVICE_REQUESTS_EXCEEDS_ERROR`) | 일일 트래픽 한도 초과 | 공공데이터포털 마이페이지에서 활용 한도 증가 신청 |
| `03` (`NODATA_ERROR`) | 해당 연도 데이터 미고시 | 내년 데이터면 정상(관보 고시 전). 올해 데이터면 포털 장애 |
| 없음 + `JSON 이 아닌 응답` | 포털 점검/게이트웨이 오류 | 다음 주 실행 대기 (캐시로 서비스는 정상 동작) |
| — (`N년 공휴일 조회 건너뜀 (시간 예산 초과)`) | 앞선 연도 조회가 시간 예산(40초)을 소진 = 포털 무응답 | 포털 상태 확인. 함수는 강제 종료 없이 정상 종료하므로 성공한 연도의 캐시는 갱신된다 |

알림 수준은 캐시 상태로 결정된다 — 해당 연도 캐시가 있고 `syncMeta.<연도>`가 3일 안쪽이면 WARNING(Sentry/Discord 알림 없음), 캐시가 없거나 3일 넘게 갱신되지 않았으면(매일 실행 연속 실패) ERROR. 즉 **Sentry에 올라온 공휴일 ERROR는 실제로 캐시가 비었거나 낡은 상태**이므로 위 표대로 조치가 필요하다.

### 3.3 서비스 전체 장애 시

1. [Firebase Status](https://status.firebase.google.com/) 확인
2. Sentry 대시보드에서 에러 패턴 확인
3. 최근 배포가 원인이면 → [ROLLBACK.md](ROLLBACK.md) 절차대로 Rules → Functions → Hosting 순 롤백

---

## 4. 데이터 관리

### 4.1 스케줄 함수 현황

`functions/src/scheduler/` 기준 (모두 `timeZone: Asia/Seoul` — 그래서 **cron 식도 KST 그대로** 쓴다. UTC 로 환산해 적으면 15시간 어긋난다):

| 함수 | 스케줄 (KST) | 하는 일 |
|------|-------------|---------|
| `backupFirestore` | 매주 일요일 03:00 | Firestore **전체** 관리형 export (`collectionIds: []`) → `gs://<기본 버킷>/backups/firestore/YYYY-MM-DD/` (기본 버킷 = `disability-after-school.firebasestorage.app`, 날짜는 KST). 실패 시 ERROR 로그 → Sentry·Discord 알림 |
| `autoPurgeOrgs` | 매주 일요일 04:00 | soft delete/탈퇴 30일 경과 기관 + 소속 users 영구 삭제 |
| `cleanupRateLimits` | 매일 04:30 | 만료된 `_rateLimits` 문서 정리 |
| `cleanupCertificateImages` | 매일 04:45 | 심사 끝난 지 30일 경과 기관의 고유번호증 사본 Storage 삭제 (일요일 purge 04:00 과 겹치지 않게 04:45) |
| `syncHolidaysScheduled` | 매일 10:30 | 공공데이터 공휴일 → `system/holidays` 캐싱 |
| `reconcileRevokedAccess` | 매일 03:20 | 퇴사·비활성(`resigned`·`disabled`) 사용자의 claims 회수·refresh token 폐기·Auth 계정 잠금을 대조해 어긋난 것을 바로잡는다 (트리거·`disableUser` 실패 대비 안전망) |
| `auditOrphanReferences` | 매주 화요일 05:00 | 승인 기관의 고아 참조 탐지 → Discord 알림 (쓰기 없음) |
| `computeDashboardStats` | 6시간 간격 | 슈퍼관리자 대시보드 통계 사전 집계 (빈도 상향 금지 — [do-not-reintroduce R8](.agent/rules/do-not-reintroduce.md)) |

### 4.2 백업 확인·복구

- **자동 백업**: 위 `backupFirestore` — 매주 일요일 03:00 KST, 전체 컬렉션.
- **확인**: Firebase Console → Storage → `backups/firestore/` 폴더에 최신 일요일 날짜 존재.
  Discord 에 `backupFirestore` ERROR 알림이 오면 그 주 백업이 없을 수 있다 — 아래 IAM 부터 확인한다.
- **필요 IAM** (코드로 못 고침): 함수 런타임 서비스 계정에 프로젝트 `roles/datastore.importExportAdmin`,
  기본 버킷에 `roles/storage.admin`. 없으면 `7 PERMISSION_DENIED` 로 실패한다(통합돌봄 2026-08 사례).
- **작업 상태**: 함수는 export 를 **시작**만 한다. 완료 여부는 `gcloud firestore operations list` 로 확인.
- **보존**: `storage-lifecycle.json` 이 `backups/` 를 90일 뒤 삭제한다(수동 적용 — `.agent/workflows/storage-lifecycle.md`).
- **복구**: 관리형 export 포맷이므로 `gcloud firestore import gs://disability-after-school.firebasestorage.app/backups/firestore/<날짜>/` 로 복원한다.
  (2026-10 이전 코드는 존재하지 않는 `<프로젝트>.appspot.com` 버킷을 대상으로 해 백업이 만들어지지 않았을 수 있다.)
  ⚠️ import는 기존 문서를 덮어쓴다 — 부분 복구가 필요하면 별도 프로젝트/에뮬레이터에 import 후 필요한 문서만 옮길 것.
- **수동 JSON 내보내기**: `npm run db-export` (`scripts/db-export.ts`).

---

## 5. 보안 관리

### 5.1 환경변수·시크릿 갱신

시크릿(비밀값)은 Secret Manager, 비밀이 아닌 설정은 `.env` — 분리 기준과 배포 충돌 주의사항은
`functions/src/utils/secretParams.ts` 주석과 [ADR-0001](docs/decisions/0001-deploy-env-and-secret-hardening.md) 참고.

| 키 | 위치 | 갱신 방법 |
|----|------|----------|
| `ANTHROPIC_API_KEY` `GEMINI_API_KEY` `TOSS_SECRET_KEY` `GMAIL_APP_PASSWORD` `ALIMTALK_PROXY_TOKEN` | Secret Manager | `firebase functions:secrets:set <키>` → `firebase deploy --only functions` (**`functions/.env`에 같은 키가 남아 있으면 배포가 400으로 실패**) |
| `GMAIL_USER` `ALIMTALK_PROXY_URL` `NEW_ORG_ALERT_EMAIL` `HOLIDAY_API_KEY` `DISCORD_WEBHOOK_URL` `SENTRY_DSN_FUNCTIONS` | `functions/.env` | 값 수정 → `firebase deploy --only functions` |
| `VITE_SENTRY_DSN` 등 `VITE_*` | 루트 `.env` (CI는 `ENV_FILE` 시크릿) | 값 수정 → 빌드+배포 |

### 5.2 Firebase 보안 규칙

```bash
# 현재 규칙 확인
cat firestore.rules
cat storage.rules

# 규칙만 배포 (긴급 시 — 평소에는 master 머지 시 deploy.yml 이 firestore·storage 규칙을 함께 배포한다)
firebase deploy --only firestore:rules,storage
```

> 자동 배포 순서: Functions·Firestore rules·indexes·Storage rules → Hosting.
> 백엔드를 먼저 올려 새 프론트가 아직 없는 함수·규칙을 부르는 창을 없앤다.

**핵심 원칙:**
- 슈퍼관리자: 모든 organizations 읽기/쓰기
- 기관관리자: 자기 기관 데이터만
- 직원: 자기 기관 읽기, 자기 기록만 쓰기
- 기관 간 데이터 완전 격리 — 격리 필드는 컬렉션별로 다름: 대부분 `orgId`, 일부(`organizations`·`users`·`classMatchings`)는 `organizationId` ([AGENTS_SHARED.md](AGENTS_SHARED.md) §4 매핑 참고)

### 5.3 의존성 보안 감사 게이트

`npm run audit`(`scripts/security-audit.ts`)는 **pre-push 훅과 배포(deploy.yml `Security audit`)** 에서 돈다.
루트와 `functions/` 둘 다 검사하며, 2026-11 부터 아래 경우 실패(=푸시·배포 차단)한다.

| 상황 | 결과 |
|------|------|
| Critical 또는 **High** 취약점 1개 이상 | 실패 |
| `npm audit` 자체 실패(타임아웃 120초·응답 해석 불가) | 실패 — 감사를 못 했으면 통과시키지 않는다 |
| Moderate·Low 만 | 통과 (리포트만) |

**막혔을 때:**
1. `npm audit fix` 와 `cd functions && npm audit fix` 를 실행한다 (메이저 업그레이드가 필요한 `--force` 는 쓰지 말고 따로 검토).
2. lockfile 변경을 PR 로 올려 CI 통과 후 머지한다.
3. 상위 패키지가 아직 패치를 내지 않아 **고칠 수 없는 High** 라면, 비상 우회 `SECURITY_AUDIT_ALLOW_HIGH=1` 로 High 만 경고로 낮춘다 (Critical·감사 실패는 그대로 차단).
   - 로컬 푸시: `SECURITY_AUDIT_ALLOW_HIGH=1 git push`
   - 배포: deploy.yml `Security audit` 단계에 `env: SECURITY_AUDIT_ALLOW_HIGH: "1"` 을 넣은 PR 을 올리고, 패치가 나오면 **반드시 되돌린다**.

### 5.4 공개 저장소 동기화

이 저장소(비공개)는 **공개로 바꾸지 않는다.** 커밋 이력과 PR 참조(`refs/pull/*`)에 실제 이용자 실명·장애 유형이 담긴 엑셀과 운영 DB 백업이 남아 있기 때문이다 (2026-12 삭제, [docs/방과후-분기-체크리스트.md](docs/방과후-분기-체크리스트.md) §4).
공개본은 이력 없는 별도 저장소 [dreamworker0/disability-after-school-program](https://github.com/dreamworker0/disability-after-school-program) (MIT) 이고, `npm run sync:public` 으로만 갱신한다.

```bash
npm run sync:public             # 시험 실행 — 바뀌는 파일·뺀 파일·검사 결과만 출력
npm run sync:public -- --push   # 실제 푸시 (origin/master 기준)
```

- 공개본에는 동기화할 때마다 `sync: 비공개 저장소 <sha> 반영` 커밋이 1개씩 쌓인다. 비공개 저장소의 커밋·작성자·메시지는 올라가지 않는다.
- 표·문서 파일(`xlsx`·`csv`·`hwp`·`pdf` 등), `backups/`, `.env*`(예시 제외), 키·자격증명 파일은 **내용과 상관없이 뺀다.** 서식 샘플이 필요하면 실데이터 없는 파일을 공개본에만 따로 넣는다.
- 아래면 멈춘다: 공개 저장소의 Actions 가 켜져 있음(배포 워크플로 방지), `LICENSE` 없음, 비밀키·주민등록번호·더미가 아닌 휴대전화 번호 발견. 실명은 패턴으로 못 잡으므로 실데이터 파일은 애초에 커밋하지 않는다.
- 검사 규칙: `scripts/lib/publicSync.ts` (테스트 `scripts/__tests__/publicSync.test.ts`).

---

## 6. 모니터링 도구

| 도구 | 대상 | URL |
|------|------|-----|
| Firebase Console | Firestore, Auth, Functions, Hosting | [console.firebase.google.com](https://console.firebase.google.com) |
| Sentry | 프론트엔드 런타임 에러 | Sentry 프로젝트 대시보드 |
| GitHub Actions | CI/CD 파이프라인 상태 | GitHub → Actions 탭 |
| Cloud Storage | 백업 데이터 | Firebase Console → Storage |

---

## 7. 유용한 명령어 모음

```bash
# 개발 서버 실행
npm run dev

# 전체 배포 (표준 경로는 master 푸시 → GitHub Actions 자동 배포)
fnm use 24 && npm run build && firebase deploy

# Functions만 배포
firebase deploy --only functions

# 보안 규칙만 배포
firebase deploy --only firestore:rules,storage

# Functions 로그 확인
firebase functions:log -n 50

# 보안 감사
npm run audit

# Functions 상태 점검
npm run health

# 단위 테스트
npm test

# E2E 테스트
npm run test:e2e
```
