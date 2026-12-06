---
description: Cloud Storage의 임시 폴더에 쌓이는 데이터에 수명 주기를 설정하여 비용을 절감하는 워크플로우 파일
---

# Cloud Storage 자동 삭제(Lifecycle) 설정 워크플로우

> ⚠️ **일회성 설정 완료** — 이 설정은 이미 프로덕션 버킷에 적용된 일회성 작업이다.
> 규칙을 바꾸거나(`storage-lifecycle.json` 수정) 새 버킷에 재적용할 때만 참고할 것.

Firebase Cloud Storage는 시간이 지남에 따라 임시 파일들(`temp/`, `exports/` 등)이 누적되어 하드디스크 보관 요금이 증가할 수 있습니다. 
이를 방지하기 위해 생성해놓은 `storage-lifecycle.json` 규칙을 수명 주기에 등록해야 합니다.

이 워크플로우를 실행하려면 먼저 **GCP(Google Cloud CLI)가 설치**되어 있고, 로그인이 되어 있어야 합니다.

1. 터미널(혹은 PowerShell)에서 다음 명령을 실행하여 현재 로그인 상태와 프로젝트를 확인합니다.
```bash
gcloud auth login
gcloud config set project [YOUR_PROJECT_ID]
```

2. 루트 경로에 저장된 `storage-lifecycle.json` 파일을 대상 스토리지 버킷에 적용합니다. 이 프로젝트의 버킷은 `disability-after-school.firebasestorage.app` 입니다. (2024년 이후 생성된 Firebase 프로젝트는 `.appspot.com` 이 아닌 `.firebasestorage.app` 을 기본 버킷으로 씁니다.)
```bash
gsutil lifecycle set storage-lifecycle.json gs://[YOUR_BUCKET_NAME]
```

3. 올바르게 설정되었는지 다음 명령으로 확인합니다.
```bash
gsutil lifecycle get gs://[YOUR_BUCKET_NAME]
```

위 명령어들을 통해 30일이 초과한 특정 폴더 안의 이미지들은 완전히 자동 삭제되어 추가 요금 청구를 막아줍니다.

> **2026-10-07 추가 — `backups/` 90일 삭제 규칙** (주간활동 앱 ADR-0014 와 동일).
> 목적은 비용이 아니라 **파기 의무**다: autoPurgeOrgs(탈퇴 +30일)·고유번호증 정리가 개인정보를 지워도
> 주간 Firestore 전체 백업이 사본을 무기한 갖고 있으면 파기가 완결되지 않는다. 90일 ≈ 주간 스냅샷 13개.
> 이 규칙은 `firebase deploy` 로 반영되지 않는다 — 위 2번 명령으로 **수동 적용**해야 하며,
> 적용 즉시 90일이 지난 백업은 삭제된다. 90일보다 오래된 시점으로는 복구할 수 없게 된다.
