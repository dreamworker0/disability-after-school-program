---
description: 배포 장애 시 이전 버전으로 신속 롤백 — 상세 절차의 SSoT는 루트 ROLLBACK.md
---

# /rollback — Firebase 배포 롤백 워크플로우

배포 후 장애 발생 시 이전 상태로 되돌린다. **상세 절차·명령의 SSoT는 [`ROLLBACK.md`](../../ROLLBACK.md)** —
이 문서는 진입점과 순서만 요약한다 (중복 유지 금지).

## 롤백 순서 (ROLLBACK.md 기준)

```
1. Firestore/Storage Rules 롤백  (데이터 보호 최우선)
2. Cloud Functions 롤백           (서버 로직 복구)
3. Hosting 롤백                   (프론트엔드 복구)
```

> Firebase 프로젝트 ID: `disability-after-school` (`.firebaserc`)

## 빠른 참조

| 상황 | 조치 |
|------|------|
| Firestore 권한 거부 대량 발생 | Rules 롤백 → ROLLBACK.md §3 |
| Cloud Function 500 에러 | Functions 롤백 → ROLLBACK.md §2 + `/logs`로 원인 확인 |
| 프론트 흰 화면 / JS 에러 | Hosting 롤백 → ROLLBACK.md §1 (Console이 가장 빠름) |
| 데이터 오염 | 롤백 전 `/db-export`로 현재 상태 백업 후 진행 |

## 롤백 후 체크리스트

- [ ] 사용자 접속 정상 확인
- [ ] Sentry 대시보드에서 신규 에러 감소 확인
- [ ] `/logs`로 Functions 로그 확인
- [ ] 원인 분석 → 수정 → `/ci-check` 통과 후 재배포 (master 푸시 = 재배포)
