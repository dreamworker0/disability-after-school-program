# ADR-0003: voucherPayments 평행 조회 경로·타입 미통합

- **상태**: 부채 (미해결, 의식적으로 안고 감)
- **날짜**: 기록 2026-06-18

## 맥락

`voucherPayments`(바우처 결제) 도메인에 **조회 경로 2종**과 **타입 3종**이 통합되지 않은 채 공존한다.

### 조회 경로 2종
1. **공식 경로** — [src/lib/firestore/voucherPayments.ts](../../src/lib/firestore/voucherPayments.ts) `getVoucherPaymentsByYearMonth`.
   Zod(`VoucherPaymentSchema`) 검증 + 에러 처리. `monthlyOrgData`·월간보고서 훅에서 사용.
2. **직접 쿼리 경로** — [src/hooks/useVoucherUpload.ts](../../src/hooks/useVoucherUpload.ts) 내부에서
   `getDocs(query(collection(db,'voucherPayments'), …))` 후 `as` 캐스트(스키마 미적용). 업로드 화면 통계용.

### 타입 3종
| 타입 | 위치 | 검증 | 용도 |
|------|------|------|------|
| `VoucherPayment` | [src/types/voucherPayment.ts](../../src/types/voucherPayment.ts) | Zod | Firestore 저장 구조(정본) |
| `VoucherRow` | [src/utils/voucherParserUtils.ts](../../src/utils/voucherParserUtils.ts) | 없음 | 엑셀 파서 중간 구조 |
| `SavedVoucher` | [src/hooks/useVoucherUpload.ts](../../src/hooks/useVoucherUpload.ts) | 없음 | 업로드 UI 상태 |

필드명도 어긋난다(예: `serviceType` ↔ `businessType`, `retroReason` ↔ `retroactiveReason`).

## 결정 (방향 — 아직 미실행)

정본은 `VoucherPayment`(Zod)로 두고, 조회는 공식 경로(`voucherPayments.ts`)로 일원화한다.
`VoucherRow`는 파서→정본 변환의 중간 단계로만 두고 필드명을 정본에 맞춰 정규화한다.

## 현재 상태 (왜 안고 가는가)

- 두 경로·세 타입 모두 **동작은 한다.** 직접 쿼리 경로는 수년째 운영 중.
- 정본 외 경로는 **Zod 검증을 거치지 않아** `AI_RULES.md` Rule 1(안전 파싱) 정신에 어긋나고,
  필드명 불일치로 리팩터링 시 사일런트 버그 위험이 있다.
- 통합은 엑셀 파서→저장 파이프라인 전반을 건드려야 해 범위가 커서, 우선순위에서 밀려 부채로 남았다.

## 진행 (2026-10-09, ADR-0011)

- 호출처가 없던 정본 형상 저장 함수 `uploadVoucherPayments` 를 제거했다 — 저장 경로는 `saveVoucherRows` 하나.
- 두 형상의 필드명 차이(`providerName`↔`staffName`, `targetPersonnel`↔`headcount`, `usedHours`↔`totalMinutes`,
  `retroactiveReason`↔`retroReason`)는 중복 판정 지문(`voucherFingerprint`)에서만 정규화로 흡수했다.
  운영 데이터 623건은 전부 현행(`VoucherRow`) 형상이다(2026-10-09 진단).

## 남은 작업

- `useVoucherUpload`의 직접 쿼리를 `getVoucherPaymentsByYearMonth`(+ 누적용 쿼리 헬퍼 신설)로 교체.
- `VoucherRow` 필드명을 `VoucherPayment` 에 맞춰 정규화하고, 파서 출력 → 정본 변환 지점을 한 곳으로.
- 교체 후 `as` 캐스트 제거(Rule 1 준수).
