---
name: add-storage-upload
description: 파일/이미지 업로드 기능을 추가하거나 확장할 때 사용하는 가이드 — Storage vs Firestore data URI 선택, browser-image-compression 압축, storage.rules 경로 추가, 수명주기 정리 스케줄러
---

# 파일/이미지 업로드 추가 스킬

업로드 기능은 **저장 위치 결정 → 클라이언트 압축 → 업로드 경로 → storage.rules → 수명주기 정리** 순서로 설계한다. 이 저장소에는 세 가지 검증된 업로드 패턴이 이미 있으므로, 새 기능은 그중 하나를 복제한다.

> ⛔ **기관 직인(seal)은 Storage로 옮기지 말 것.** 직인은 의도적으로 Firestore `organizations` 문서의 `sealImageDataUrl` 필드에 **data URI(PNG)** 로 저장한다. 인쇄·캡처 출력물에 들어가는 이미지는 Storage URL이면 CORS 미설정 시 누락된다 — 과거 실제 사고로 확정된 설계다 ([add-print-view](../add-print-view/SKILL.md) §3, `src/hooks/useSettings.ts`의 `handleSealUpload` 주석). "Storage로 정리하자"는 리팩터 제안이 와도 거부한다.

---

## 1. 결정 가이드 — Storage vs Firestore data URI

| 조건 | 저장 위치 | 근거 |
|---|---|---|
| 인쇄물/캡처/출력 문서에 삽입되는 작은 이미지 (직인 등) | **Firestore data URI** | CORS 회피 — 출력 경로에서 외부 URL 이미지는 깨질 수 있음 |
| 일반 첨부 이미지 (피드백, 신고 등) | **Storage** (클라이언트 직접 업로드) | 문서 1MB 한도, 다운로드 URL로 충분 |
| 미인증/익명 사용자의 증빙 서류 (기관 신청 등) | **Storage** (base64 → 콜러블 → 서버 업로드) | 신청자는 아직 Custom Claims가 없어 클라이언트 직접 업로드 권한 부여가 곤란 |

data URI를 쓸 때의 **하드 리밋**: Firestore 문서는 1MB. 직인 패턴처럼 강하게 압축(0.2MB/500px)하고, 저장 전 `dataUrl.length > 500_000`이면 차단하는 안전선을 둔다.

---

## 2. 클라이언트 압축 — browser-image-compression

세 곳 모두 같은 관례를 쓴다 (`src/components/common/FeedbackForm.tsx`, `src/hooks/useOrgApplication.ts`, `src/hooks/useSettings.ts`):

```ts
// 압축 라이브러리(~20KB gz)는 업로드 시점에만 동적 import — 번들에 정적 포함 금지
const { default: imageCompression } = await import('browser-image-compression');
const compressed = await imageCompression(file, {
    maxSizeMB: 1,            // 첨부: 1MB / 직인: 0.2MB
    maxWidthOrHeight: 1200,  // 첨부: 1200px / 직인: 500px
    useWebWorker: true,
    fileType: 'image/jpeg',  // 직인은 'image/png' — 투명 배경 보존
});
```

- **항상 동적 import** — 정적 import는 랜딩/경량 엔트리 번들을 키운다.
- 압축 실패 시 원본으로 폴백할지(첨부), 업로드를 중단할지(직인 — 용량 안전선) 용도에 맞게 결정.
- 압축 **전에** 타입·크기 1차 검증: 허용 MIME 화이트리스트 + 5MB 상한 (예: `useOrgApplication.ts`의 `ALLOWED_TYPES`/`MAX_FILE_SIZE`).

---

## 3. 업로드 경로 3패턴

### A. 클라이언트 직접 업로드 (로그인 사용자 첨부)
`src/components/common/FeedbackForm.tsx` 참고:

```ts
import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import { storage } from '../../lib/firebase';   // src/lib/firebase.ts 의 export

const storageRef = ref(storage, `feedbacks/${user.uid}/${Date.now()}_${i}.jpg`);
await uploadBytes(storageRef, compressed);
const url = await getDownloadURL(storageRef);   // URL은 Firestore 문서에 저장
```

경로에 **소유자 식별자(uid 또는 orgId)를 반드시 포함**한다 — rules가 경로 변수로 소유권을 검증하기 때문.

### B. 서버 사이드 업로드 (익명/미인증 사용자)
`functions/src/api/submitOrgApplication.ts` 참고: 클라이언트는 파일을 base64로 변환해 콜러블에 전달 → 서버가 디코딩·5MB 재검증 → `bucket.file(path).save(buffer, { metadata: { contentType, metadata: { firebaseStorageDownloadTokens: uuidv4() } } })` → 클라이언트 SDK와 동일 형식의 다운로드 URL을 직접 조립해 Firestore에 저장. rate limit(`checkRateLimitByUid`) 필수.

### C. Firestore data URI (출력물용 소형 이미지)
`src/hooks/useSettings.ts`의 `handleSealUpload` 참고: 압축(PNG) → `blobToDataUrl` → 길이 안전선 검사 → `updateOrganization(orgId, { sealImageDataUrl: dataUrl })`. Storage를 전혀 거치지 않는다.

---

## 4. storage.rules 확장 패턴

`storage.rules`는 Firestore rules와 **별개 파일·별개 헬퍼**다. Custom Claims 기반 `isSuperAdmin()` / `isOrgMember(orgId)` (`request.auth.token.orgId` — Firestore `get()` 호출 최소화)를 쓰되, Claims가 아직 없는 사용자(기관 신청자)는 `firestore.get(...)` 폴백으로 검증한다.

새 경로 추가 시 기존 블록을 복제한다:

```
// 예: 본인 폴더 업로드 (feedbacks/{userId}/{fileName} 블록과 동일 골격)
match /myFeature/{userId}/{fileName} {
  allow read: if (request.auth != null && request.auth.uid == userId) || isSuperAdmin();
  allow write: if request.auth != null
               && request.auth.uid == userId
               && request.resource.size < 5 * 1024 * 1024          // ① 크기 상한 필수
               && request.resource.contentType.matches('image/.*'); // ② MIME 검증 필수
}
```

- **①②는 생략 금지** — 클라이언트 검증은 우회 가능하므로 rules가 최종 방어선.
- 기관 단위 경로면 `/organizations/{orgId}/...` 블록처럼 `isOrgMember(orgId)`로 격리.
- 배포: `firebase deploy --only firestore:rules,storage` (Storage rules는 코드 배포와 별도).
- Claims 기반 검증이므로 역할/기관이 갓 바뀐 사용자는 토큰 갱신(`getIdToken(true)`) 전까지 거부될 수 있다 — permission-denied 처리 원칙은 [handle-firebase-auth-stability](../handle-firebase-auth-stability/SKILL.md).

---

## 5. 수명주기 정리 스케줄러

증빙·PII 파일은 **보존 기한을 정하고 스케줄러로 삭제**한다. 표준 예: `functions/src/scheduler/cleanupCertificateImages.ts` — 승인 30일 경과한 기관의 고유번호증을 매일 KST 04:45에 삭제.

핵심 골격:
- `onSchedule({ schedule: "45 4 * * *" /* KST 04:45 — timeZone 이 Asia/Seoul 이면 cron 도 KST 기준. UTC 로 환산하지 말 것 */, timeZone: "Asia/Seoul", retryCount: 1 }, ...)`
- 대상 쿼리(Firestore 필드 기준) → 파일 삭제(`file.exists()` 확인 후 `file.delete()`, 확장자 여러 개면 모두 시도) → **Firestore의 URL 필드 초기화** (파일만 지우면 죽은 URL이 남는다).
- 기관/문서 단위 `try/catch` — 한 건 실패가 전체 배치를 중단시키지 않게.

문서 삭제 시 첨부 파일도 함께 지워야 하는 기능이라면, 삭제 로직(콜러블/트리거)에서 Storage 삭제를 같이 처리하거나 정리 스케줄러 대상에 포함시킨다 — **고아 파일은 저절로 사라지지 않는다.**

---

## 6. 흔한 함정

| 함정 | 예방 |
|---|---|
| 출력물용 이미지를 Storage에 저장 | 인쇄/캡처에 들어가면 data URI (§1, 직인 사고) |
| `browser-image-compression` 정적 import | 동적 import — 랜딩/신청 화면 첫 로드 번들 보호 |
| rules에 크기/contentType 검증 누락 | `request.resource.size` + `contentType.matches(...)` 필수 |
| 경로에 소유자 식별자 없음 | `{userId}`/`{orgId}` 경로 변수로 rules 소유권 검증 |
| 다운로드 URL만 지우고 파일 방치 (또는 반대) | 파일 삭제 + URL 필드 초기화는 한 세트 |
| data URI가 문서를 비대화 | 압축 + 길이 안전선(직인은 500KB) — Firestore 문서 1MB 한도 |
| 익명 사용자에게 클라이언트 직접 업로드 허용 시도 | base64 → 콜러블 서버 업로드 패턴(§3-B) 사용 |

---

## 7. 체크리스트

- [ ] 저장 위치 결정 (§1) — 출력물 삽입 이미지는 data URI, 그 외 Storage
- [ ] 클라이언트: MIME 화이트리스트 + 5MB 검증 → 동적 import 압축 → 업로드
- [ ] Storage 경로에 uid/orgId 포함, `storage.rules`에 read/write 블록 추가 (크기·MIME 검증 포함)
- [ ] rules 배포 (`--only firestore:rules,storage`) 후 실제 계정으로 업로드/열람 확인
- [ ] 다운로드 URL을 Firestore 문서에 저장하고, 삭제/보존기한 시 파일+URL 동시 정리
- [ ] 증빙·PII 파일이면 정리 스케줄러 검토 (`cleanupCertificateImages` 패턴)
- [ ] 서버 업로드 콜러블이면 rate limit + 서버측 크기 재검증
