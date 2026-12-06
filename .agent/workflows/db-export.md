---
description: 프로덕션 Firestore 주요 컬렉션을 로컬 JSON으로 백업 (scripts/db-export.ts)
---

# Firestore 로컬 백업 (DB Export)

프로덕션 Firestore의 주요 컬렉션을 JSON으로 내려받아 보관한다.
스크립트는 이미 존재한다: `scripts/db-export.ts` (`npm run db-export`).

> ⚠️ **프로덕션 데이터를 읽는다.** GCP 인증이 선행돼야 한다:
> `gcloud auth application-default login` 또는 `GOOGLE_APPLICATION_CREDENTIALS` 환경변수.

## 실행

```bash
npm run db-export
```

## 참고

- 백업 대상 컬렉션 목록은 `scripts/db-export.ts`의 `TARGET_COLLECTIONS`에서 관리한다.
  새 핵심 컬렉션을 추가했으면 이 목록도 갱신할 것.
- 롤백/장애 대응 전 현재 상태 백업 용도로도 사용한다 (→ `/rollback`, `ROLLBACK.md`).
