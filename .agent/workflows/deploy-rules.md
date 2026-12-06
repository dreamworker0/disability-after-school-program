---
description: Firestore 및 Storage 보안 규칙만 빠르게 검증하고 배포하는 워크플로우
---

# 🛡️ Firebase 보안 규칙 배포 (Rules Only)

이 워크플로우는 `firestore.rules` 또는 `storage.rules` 파일을 수정한 후, 전체 앱이나 Functions 배포 없이 규칙만 빠르게 배포할 때 사용합니다.

## 실행 조건

- Firebase CLI에 로그인되어 있어야 함 (`firebase login`)
- 올바른 Firebase 프로젝트가 설정되어 있어야 함 (`firebase use`)

## 실행 단계

// turbo
```bash
# 1. 규칙 구문 및 유효성 검사 (Dry-run)
firebase deploy --only firestore:rules,storage --dry-run
```

// turbo
```bash
# 2. 실제 규칙 배포
firebase deploy --only firestore:rules,storage
```

## 완료 후 확인 사항

1. 배포 후 클라이언트 앱에서 데이터를 읽고 쓰거나 파일을 업로드하여 권한 오류가 발생하지 않는지 확인합니다.
2. 만약 권한 오류가 발생한다면 브라우저의 Network 탭이나 Console에서 상세 오류(`Missing or insufficient permissions`)를 확인하고 룰을 재수정합니다.
