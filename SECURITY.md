# 보안 정책

이 서비스는 장애청소년 이용자의 활동 기록을 다룹니다. 보안 문제를 찾으셨다면 공개 이슈에 올리지 말고 아래 방법으로 비공개로 알려 주세요.

## 제보 방법

1. 공개 저장소의 [**Security → Report a vulnerability**](https://github.com/dreamworker0/disability-after-school-program/security/advisories/new)를 엽니다.
2. 다음 내용을 적어 주세요.
   - 문제가 있는 곳 (화면, Cloud Function 이름, 보안 규칙, 파일 경로 등)
   - 재현 방법
   - 예상되는 영향 (예: 다른 기관의 데이터를 볼 수 있음)
3. 제보 내용은 저장소 관리자만 볼 수 있습니다.

## 대상

- 이 저장소의 코드 (`firestore.rules`, `storage.rules`, `functions/` 포함)
- 운영 서비스 [disability-after-school.web.app](https://disability-after-school.web.app)
- 보안 수정은 최신 `master`에만 반영합니다.

## 확인하실 때 지켜 주세요

- 운영 서비스에서는 **본인이 만든 계정과 기관의 데이터로만** 확인해 주세요. 다른 기관이나 이용자의 데이터를 열람·수정·삭제하지 마세요.
- 문제를 확인했다면 거기서 멈추고 제보해 주세요. 실제 데이터를 내려받거나 보관하지 마세요.
- 제보에 실제 이용자의 개인정보를 넣지 마세요. 필요하면 항목 이름이나 문서 ID만 적어 주세요.
- 서비스 거부(DoS), 대량 자동 요청, 사회공학·피싱은 하지 마세요.
- 로컬에서 확인할 때는 Firebase 에뮬레이터를 쓸 수 있습니다 (`e2e/emulator/README.md`).

## 처리

제보를 받으면 내용을 확인해 답변드리고, 수정한 뒤 공개 저장소에 반영합니다. 수정이 반영되기 전까지는 내용을 공개하지 말아 주세요.
