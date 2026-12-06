# ADR-0011: 바우처 결제 — 취소 행은 '제외만', 합산 규칙 일원화, 업로드 중복 차단

- 상태: **Accepted**
- 날짜: 2026-10-09
- 관련: [src/utils/voucherPaymentRules.ts](../../src/utils/voucherPaymentRules.ts) (규칙 정본),
  [monthlyReportCalculations.ts](../../src/hooks/monthlyActivityReport/monthlyReportCalculations.ts),
  [voucherPayments.ts](../../src/lib/firestore/voucherPayments.ts) (`planVoucherUpload`·`saveVoucherRows`),
  [VoucherUploadModal.tsx](../../src/components/admin/VoucherUpload/VoucherUploadModal.tsx),
  [scripts/diagnose-voucher-cancel-and-duplicates.ts](../../scripts/diagnose-voucher-cancel-and-duplicates.ts),
  [scripts/dedupe-voucher-payments.ts](../../scripts/dedupe-voucher-payments.ts)
- 선행: [ADR-0003](0003-voucherpayments-parallel-paths.md) (voucherPayments 평행 경로·타입 — 이번에 필드명 차이는 지문 정규화로만 흡수)
- 재도입 금지: [do-not-reintroduce R15](../../.agent/rules/do-not-reintroduce.md)

## 맥락

같은 엑셀(전자바우처 결제승인)을 쓰는 장애인 주간활동 앱에서 2026-10-09 두 가지 문제가 확인됐다.
(1) 취소 행을 '같은 시간의 정상결제와 짝지어 둘 다 지우는' 규칙 때문에 재결제한 날이 거짓 '결제누락'으로
표시됐고, (2) 업로드에 중복 확인이 없어 한 기관의 한 달 결제가 두 벌 저장됐다.
이 저장소도 같은 구조인지 **코드와 운영 데이터로 따로 확인**했다.

### 코드 — 한 앱 안에서 규칙이 셋으로 갈라져 있었다

| 위치 | 화면 | 취소 행 처리 (변경 전) |
|---|---|---|
| `computeVoucherHours`·`computeVoucherAmount` | 통계 — 당사자별 누적 시간·금액, 인정결제 추가 필요시간 | 부호 반전(−). `serviceType==='인정결제'` 면 한 번 더 − |
| `computeVoucherComparisonHours` | 월간 기록지 검수(시간다름·결제누락·일지누락), 활동기록 모달 비교 | 같은 날·같은 분의 정상/소급결제와 1:1 짝지어 둘 다 제거 |
| `VoucherDashboardWidgets` | 바우처 결제 화면 카드(총 결제 금액·총 제공 시간) | 처리 없음(원본 합 — 취소 행도 더함) |
| `saveVoucherRows` | 업로드 | 중복 확인 없음 |

### 운영 데이터 — 2026-10-09 전수 진단 (읽기 전용, 623건)

`scripts/diagnose-voucher-cancel-and-duplicates.ts` 결과:

- 결제구분: 정상결제 450 · 소급결제 172 · **승인취소 1** (매입취소 0)
- 필드 형상: 623건 전부 현행 업로드 형상(`usedHours`·`providerName`·`createdAt`) — 정본 스키마 형상 0건
- 인정결제(serviceType) 20건: 전부 결제구분 '정상결제', 양수
- **취소 행 1건**(2026-03-28, 이용자 마스킹):
  | 결제구분 | 승인일시 | 시작~종료 | 시간 | 금액 |
  |---|---|---|---|---|
  | 승인취소 | 16:56:58 | 09:05~16:55 | 480분(**양수**) | 138,160(**양수**) |
  | 소급결제 | 17:01:04 | 09:05~16:55 | 480분 | 138,160 |
  | 정상결제(인정결제) | 17:01:17 | 17:01~17:01 | 450분 | 129,530 |
  - 같은 이용자·같은 승인일시의 정상/소급결제: **0건** → 취소 행이 별도 차감 행이 아니라 **원결제 행 자체**다.
  - 4분 뒤 같은 시작·종료시간의 소급결제 = 재결제.
- **완전 중복**(결제 내용 지문 동일): 순번 포함·제외 모두 **0건**. 이 저장소에는 아직 중복이 쌓이지 않았다.

즉 취소 행의 형태는 주간활동 앱과 같다. 변경 전 규칙으로 계산하면 3/28 이 이용자의 하루는:

| 규칙 | 결과 | 맞는 값 |
|---|---|---|
| 짝짓기(검수) | 취소 480 ↔ 소급 480 짝 → 0분 → **거짓 결제누락** | 480분 |
| 부호 반전(통계) | −480 + 480 + 0 = 0분 · 0원 | 480분 · 138,160원 |
| 원본 합(업로드 카드) | 480 + 480 + 450분 · 405,850원 | 480분 · 138,160원 |

## 결정

1. **취소 행(결제구분에 '취소')은 합계·대조에서 제외만 한다.** 부호를 뒤집지도, 짝짓지도 않는다.
   재결제는 별도 정상/소급결제 행으로 들어오므로 그대로 더해진다. 2026-06 송영 취소 사례(정상 390분 +
   송영 승인취소 30분 → 390분)도 제외만으로 맞는다 — 짝짓기는 그 사례를 '부호 반전'으로 풀다 생긴 우회책이었다.
2. **규칙은 한 함수에만 둔다** — `voucherContribution`/`sumVoucherContribution`
   (`src/utils/voucherPaymentRules.ts`, import 없는 순수 모듈). 통계·검수·활동기록 모달·업로드 카드가 모두 이걸 쓴다.
   인정결제(serviceType) 행은 기존 통계 규칙(정상결제 + 인정결제 차감 = 0)대로 **0**. 업로드 카드도 같은 기준이 되어
   '취소·인정결제 제외'라고 표시한다. (예전의 '승인취소+인정결제 −2×' 조합도 이제 0.)
3. **업로드 중복 차단** — 저장 전에 그 달(행별 서비스월 + 승인일시 월)의 기존 문서를 읽어, 결제 내용 지문이 같은 행을
   **개수 기준**으로 건너뛴다(`planVoucherUpload` → `selectNewVoucherRows`).
   - 지문: 승인일시·결제구분·이용자(공백 제거)·제공인력·인원·금액·시간(분)·시작·종료·결제방식·소급사유.
     업로드 메타(`createdAt`·`uploadedAt`·`uploadedBy`·`yearMonth`·`orgId`)와 **순번은 뺀다** — 이 앱의 `seq` 는
     엑셀 '순번' 열이 아니라 파서가 붙인 파일 내 행 번호라 기간이 겹치는 다른 파일에선 값이 다르다.
     `serviceType`/`businessType` 은 두 저장 형상에서 뜻이 어긋나(ADR-0003) 뺀다.
   - 레거시 필드명(`staffName`·`headcount`·`totalMinutes`·`retroReason`)은 현행 이름과 같은 값으로 정규화한다.
   - 기존 문서 조회가 실패하면 저장하지 않는다. `saveVoucherRows` 는 저장 직전에 다시 확인한다(확인 창 사이 끼어든 업로드 대비).
   - 업로드 창: 일부 중복이면 확인 창("이 파일의 결제 N건 중 M건은 이미 저장되어 있습니다. 새 결제 K건만 저장할까요?"),
     전부 중복이면 확인 창 없이 안내만.
4. **정리 스크립트**(`scripts/dedupe-voucher-payments.ts`)는 같은 `selectNewVoucherRows` 로, 기관별 문서를 업로드 묶음
   순서대로 재생해 '그때 차단이 있었다면 저장되지 않았을 문서'만 고른다. 기본 드라이런, 삭제는
   `--execute` + `--org=<기관ID>` + `FIREBASE_MIGRATION_PROD_CONFIRM=YES` 셋 다 필요, 삭제 전 `backups/voucher-dedupe/`
   (gitignore)에 원본 JSON 백업. 현재 운영 데이터 기준 삭제 대상 0건.
5. 호출처가 없던 `uploadVoucherPayments`(정본 형상 저장)는 중복 확인을 우회하는 경로가 되므로 제거했다.
   이전 진단 스크립트 `diagnose-voucher-cancel-combo.ts`(−2× 조합 조사)는 전제가 사라져 새 진단 스크립트로 대체했다.

## 남은 한계

- **원결제가 나중에 취소로 바뀐 경우의 재업로드**: 월 중간에 내려받은 엑셀을 올리고, 그 뒤 취소된 결제가 포함된
  엑셀을 다시 올리면 예전 '정상결제' 문서와 새 '승인취소' 문서는 결제구분이 달라 다른 결제로 저장된다 →
  예전 정상결제가 합계에 남는다. 2026-10-09 기준 이런 쌍(같은 승인일시의 정상/소급 + 취소)은 0건이다.
  생기면 진단 스크립트의 '같은 이용자·같은 승인일시' 항목에 잡힌다. 그때 업로드 시 같은 승인일시의 비취소 문서를
  취소로 갱신하는 방식을 검토한다.
- 같은 사람이 2분 안에 같은 파일을 두 번 저장한 경우, 정리 스크립트는 한 업로드 묶음으로 보고 남긴다(보수적). 업로드 차단이 생긴 뒤로는 일어나지 않는다.
