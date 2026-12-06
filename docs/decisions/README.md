# 결정 기록 (ADR) · 알려진 아키텍처 부채

이 디렉터리는 코드만 봐서는 알 수 없는 **아키텍처 결정의 배경**과 **의도적으로 안고 가는 부채(debt)**를
레포에 박제한다. 이전에는 이런 지식이 개인 메모리·과거 PR 설명·구두로만 존재해, 새 기여자나 다른
에이전트 세션에서는 보이지 않았다. (관련: `OPERATIONS.md`, `ROLLBACK.md` — 운영/장애 플레이북)

## 컨벤션

- 파일명: `NNNN-kebab-제목.md` (4자리 일련번호)
- 상태(Status): `Accepted`(채택·적용 완료) · `진행 중`(부분 적용, 남은 단계 있음) · `부채`(미해결, 의식적으로 안고 감) · `Superseded`(다른 ADR로 대체)
- 한 결정/부채당 한 파일. 상황이 바뀌면 해당 파일의 "현재 상태"·"남은 작업"을 갱신한다.
- 새 ADR을 추가하면 아래 인덱스에 한 줄 추가.

## 인덱스

| # | 제목 | 상태 |
|---|------|------|
| [0001](0001-deploy-env-and-secret-hardening.md) | 배포 파이프라인 가드 — .env 검증 + Secret Manager 키 분리 | Accepted |
| [0002](0002-activityplans-unify-per-beneficiary.md) | activityPlans 이용자 단위 모델 통일 | 진행 중 |
| [0003](0003-voucherpayments-parallel-paths.md) | voucherPayments 평행 조회 경로·타입 미통합 | 부채 |
| [0004](0004-city-group-type-settlement.md) | 시비 그룹형태(단가) 설정 + 통계 시비 정산표 | Superseded (→ 0007) |
| [0005](0005-monthly-delta-cache-phased.md) | 월 데이터 델타 캐시 단계적 도입 (Phase 0-1 적용) | 진행 중 |
| [0006](0006-npm-audit-accepted-risks.md) | npm audit 잔여 취약점 — 수용 근거와 숫자 해석 | 부채 |
| [0007](0007-after-school-allotted-hours.md) | 방과후 월 배정시간 66시간 기준 전환 + 시비 진입점 제거 | Accepted |
| [0008](0008-orphan-reference-policy.md) | 고아 참조 정책 — 삭제 가드·캐스케이드 분류·주기 감사 | Accepted |
| [0009](0009-org-application-document-gate.md) | 기관 신청 증빙서류 접수 게이트 (명백한 비영리 미증빙 거부) | Accepted |
| [0010](0010-dashboard-full-scan-debt.md) | 대시보드 통계 전 기간 스캔 — 완화만 하고 남긴 부채 | 부채 |
| [0011](0011-voucher-cancel-exclude-and-upload-dedupe.md) | 바우처 결제 — 취소 행 '제외만', 합산 규칙 일원화, 업로드 중복 차단 | Accepted |
