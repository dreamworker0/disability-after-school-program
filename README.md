# 🤝 장애청소년 방과후 교실 기록관리 시스템

사회복지기관·비영리단체를 위한 **장애청소년 방과후 교실 활동계획·기록 관리 웹 애플리케이션 (PWA)**

> **서비스 URL**: [disability-after-school.web.app](https://disability-after-school.web.app) (Firebase 프로젝트: `disability-after-school`)

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

### 이 저장소에 대해

- 공개 저장소 [dreamworker0/disability-after-school-program](https://github.com/dreamworker0/disability-after-school-program)은 실제 서비스를 운영하는 개발 저장소의 **공개 사본**입니다. 개발 저장소의 `master`를 주기적으로 옮겨 오며, 커밋 이력은 옮겨 온 단위로만 남습니다.
- 실제 이용자 기록, 운영 데이터 백업, 환경변수·키 파일은 들어 있지 않습니다.
- 버그 제보와 제안은 이슈로 남겨 주세요. 풀 리퀘스트는 개발 저장소에 옮겨 반영하므로 그대로 병합되지는 않습니다.
- 보안 취약점은 공개 이슈 대신 비공개로 알려 주세요. 방법은 [SECURITY.md](SECURITY.md)에 있습니다.

---

## 주요 기능

| 기능 | 설명 |
|------|------|
| 📝 활동 일지 전산화 | 활동지원사가 모바일에서 간편하게 활동 기록 작성, 시간 및 내용 관리 |
| 📅 주간/월간 계획 | 달력 UI를 통한 대상자별 활동 계획 수립, 기관 설정 기반 타임슬롯 적용 |
| 📊 통계 & 리포트 | 활동 내역 기반 월간 기록지 자동 생성(A4 인쇄 최적화) 및 기관별 대시보드 통계 |
| 📱 앱처럼 설치 | iPhone/Android 홈 화면에 추가하여 네이티브 앱처럼 사용 (PWA) |
| 🤖 AI 기관 인증 | 고유번호증/사업자등록증 OCR → 자동 승인/거절 (영리 기업 자동 차단) |
| 📴 오프라인 지원 | Firestore 오프라인 캐시, 연결 복구 시 자동 동기화 |
| 🔔 푸시 알림 | 미승인 일지, 공지사항 알림 (FCM) |
| 📱 카카오 알림톡 | 기관 승인·반려·리마인드 알림톡 자동 발송 (알리고 API) |
| 🌙 다크 모드 | 시스템/사용자 설정 기반 다크 모드 및 글꼴 크기 3단계 조절 등 접근성 강화 |
| 🔒 보안 및 안정성 | Firebase App Check 적용, 팝업 차단(COOP) 대응 및 Sentry 기반 실시간 에러 로깅 |

---

## 기술 스택

### 프론트엔드
* **Core**: Vite 8 + React 19 + TypeScript 6
* **상태 관리**: Zustand 5 (글로벌 UI 상태)
* **스타일링**: TailwindCSS v4 (반응형, 다크 모드)
* **인쇄**: 브라우저 기본 인쇄(`window.print()`) 기반 A4 출력
* **모바일 앱**: PWA + Capacitor (`android/`, `ios/`)
* **품질 관리**: Vitest (단위 테스트), Playwright (E2E 테스트)
* **모니터링**: Sentry (`@sentry/react`)

### 백엔드 & 인프라
* **인증**: Firebase Auth (Google 로그인 전용)
* **데이터베이스**: Cloud Firestore (실시간 구독 + 하이브리드 캐시)
* **서버리스**: Cloud Functions for Firebase (TypeScript ESM, Node.js 24)
* **호스팅**: Firebase Hosting
* **모니터링 & AI**: Sentry (`@sentry/node`), Claude (`@anthropic-ai/sdk`, 주), Google GenAI (`@google/genai`, 대체)
* **알림톡**: 알리고 API + Cafe24 PHP 프록시 (카카오 알림톡)

---

## 사용자 역할

| 역할 | 권한 |
|------|------|
| 시스템 관리자 | 기관 신청 승인/거절, 기관·사용자 관리, 서비스 대시보드 |
| 기관관리자 | 당사자·직원 관리, 활동 계획 조회, 일지 승인, 리포트 출력, 설정 |
| 기관직원(활동지원사) | 활동 계획 수립, 활동 일지 작성, 캘린더 조회, 내 기록 관리 |

---

## 시작하기

### 사전 요구사항

- **Node.js 24 LTS** (필수)
- Firebase CLI (`npm i -g firebase-tools`)
- `fnm use 24`로 Node 버전 전환 권장

### 설치 및 환경 설정

```bash
# 1. 의존성 설치
npm install
cd functions && npm install && cd ..

# 2. Git 프리커밋 훅 (Husky & Commitlint) 설치
npm run prepare

# 3. 환경변수 템플릿 복사 후 값 채우기
cp .env.local.example .env.local
```

### 내 Firebase 프로젝트로 실행하기

`.firebaserc`의 기본 프로젝트(`disability-after-school`)는 운영 중인 서비스입니다. 직접 띄워 보려면 본인의 Firebase 프로젝트를 만들어 연결하세요.

1. [Firebase 콘솔](https://console.firebase.google.com)에서 프로젝트를 만들고 웹 앱을 등록합니다.
2. Authentication에서 **Google 로그인**을, 그리고 Firestore·Storage·Functions를 켭니다. Functions를 쓰려면 Blaze 요금제가 필요합니다.
3. `firebase use --add`로 내 프로젝트를 고르고, 웹 앱 설정값을 `.env.local`에 넣습니다.
4. App Check를 쓰려면 reCAPTCHA v3 사이트 키를 등록해 `VITE_RECAPTCHA_V3_SITE_KEY`에 넣습니다. 비워 두면 App Check를 요구하는 Cloud Functions 호출이 거부됩니다.
5. 결제(토스페이먼츠), 알림톡, Sentry, 공휴일 API 같은 외부 연동은 값을 비워 두면 해당 기능만 동작하지 않습니다.

실제 프로젝트 없이 확인하려면 에뮬레이터를 쓰세요. `npm run test:e2e:emulator`는 Auth·Firestore 에뮬레이터에 데모 데이터를 넣고 역할별 로그인과 주요 화면을 확인합니다. Java(JDK)가 필요합니다 (`e2e/emulator/README.md`).

### 환경변수 설정

루트 `.env.local` (전체 목록 — 템플릿에 없는 항목은 필요할 때 추가):

```env
# Firebase (src/lib/firebase.ts)
VITE_FIREBASE_API_KEY=...
VITE_FIREBASE_AUTH_DOMAIN=...
VITE_FIREBASE_PROJECT_ID=...
VITE_FIREBASE_STORAGE_BUCKET=...
VITE_FIREBASE_MESSAGING_SENDER_ID=...
VITE_FIREBASE_APP_ID=...
VITE_FIREBASE_MEASUREMENT_ID=...

# FCM (src/hooks/useNotification.ts)
VITE_FIREBASE_VAPID_KEY=...

# App Check — reCAPTCHA v3 (src/lib/firebase.ts)
VITE_RECAPTCHA_V3_SITE_KEY=...
# App Check 디버그 토큰 (로컬 개발 시에만)
VITE_APPCHECK_DEBUG_TOKEN=...

# 토스페이먼츠 결제 (src/components/payment/PaymentPage.tsx)
VITE_TOSS_CLIENT_KEY=...

# Sentry (src/lib/sentry.ts)
VITE_SENTRY_DSN=...

# Firebase 에뮬레이터 연결 (로컬/E2E 전용 — 'true'일 때만)
VITE_USE_EMULATORS=false
```

`functions/.env` 파일 (템플릿 없음, 직접 생성) — **비밀이 아닌 설정만** 여기에 둔다:

```env
# Gmail SMTP 발신 계정 (nodemailer — 기관 승인/신청 알림 메일)
GMAIL_USER=...
# 신규 기관 신청 알림 수신 주소
NEW_ORG_ALERT_EMAIL=...
# 카카오 알림톡 Cafe24 프록시
ALIMTALK_PROXY_URL=...
# 공휴일 API (공공데이터 포털)
HOLIDAY_API_KEY=...
# Discord 웹훅 알림 (옵션)
DISCORD_WEBHOOK_URL=...
# Sentry for Functions (옵션)
SENTRY_DSN_FUNCTIONS=...
```

**비밀값은 Secret Manager** (`firebase functions:secrets:set <키>`)로 관리하며, `functions/.env`에
같은 키가 남아 있으면 배포가 실패한다 (`functions/src/utils/secretParams.ts` 주석 참고):

```
ANTHROPIC_API_KEY     # 생성형 AI 주 공급자 Claude (ocrDocument, askAI 등 — utils/aiClient.ts)
GEMINI_API_KEY        # 생성형 AI 대체 공급자 Gemini (Claude 실패 시)
TOSS_SECRET_KEY       # 토스페이먼츠 결제 승인 (confirmPayment)
GMAIL_APP_PASSWORD    # Gmail SMTP 앱 비밀번호
ALIMTALK_PROXY_TOKEN  # 알림톡 프록시 인증 토큰
```

---

## npm 스크립트

개발 및 운영에 필요한 주요 명령어들입니다.

### 실행 및 빌드
| 명령어 | 설명 |
|--------|------|
| `npm run dev` | 개발 서버 실행 (Vite, localhost:5173) |
| `npm run build` | 프로덕션 빌드 |
| `npm run preview` | 프로덕션 빌드 로컬 프리뷰 (Vite preview) |

### 코드 품질 및 테스트
| 명령어 | 설명 |
|--------|------|
| `npm run lint` | ESLint 실행 |
| `npm run type-check` | TypeScript 타입 검사 (`tsc --noEmit`) |
| `npm test` | 단위 테스트 실행 (Vitest) |
| `npm run test:e2e` | E2E 테스트 실행 (Playwright, mock 인증 — 비로그인 화면 위주) |
| `npm run test:e2e:emulator` | 에뮬레이터 E2E (실제 인증·보안 규칙·데모 데이터) |
| `npm run test:rules` | Firestore 보안 규칙 테스트 (에뮬레이터 필요) |
| `cd functions && npm test` | Cloud Functions 단위 테스트 (Jest) |

### 유틸리티 및 스크립트
| 명령어 | 설명 |
|--------|------|
| `npm run audit` | 보안 감사 및 커스텀 체크 실행 |
| `npm run health` | Cloud Functions 상태 및 헬스 체크 |
| `npm run db-export` | Firestore 주요 데이터 백업 내보내기 |
| `npm run db-seed` | 로컬 에뮬레이터용 더미 데이터 시딩 |

---

## 배포

운영 서비스는 개발 저장소의 `master`에 병합되면 GitHub Actions(`.github/workflows/deploy.yml`)로 자동 배포됩니다. 공개 저장소에서는 Actions가 꺼져 있습니다. 내 Firebase 프로젝트에 직접 배포할 때는 `firebase use`로 프로젝트를 확인한 뒤 아래 명령을 씁니다.

```bash
# 전체 배포 (프론트 + Functions + Rules)
fnm use 24
npm run build
firebase deploy

# Cloud Functions만 배포
firebase deploy --only functions

# 보안 규칙 및 스토리지 룰 배포
firebase deploy --only firestore:rules,storage
```

---

## 프로젝트 구조

```
disability-after-school-program/
├── android/ · ios/                   Capacitor 모바일 앱 래퍼
├── docs/                             운영 문서, 아키텍처 결정 기록(docs/decisions/)
├── public/
│   ├── firebase-messaging-sw.js      FCM Service Worker
│   └── manifest.json                 PWA 매니페스트
├── src/
│   ├── components/
│   │   ├── auth/                     인증 로직
│   │   ├── superAdmin/               시스템 관리자 화면
│   │   ├── admin/                    기관관리자 화면 (대시보드, 당사자, 계획, 기록)
│   │   ├── employee/                 활동지원사 화면 (모바일 캘린더, 일지 등록)
│   │   └── common/                   공통 UI 컴포넌트
│   ├── store/                        Zustand 전역 상태
│   ├── hooks/                        커스텀 훅 (비즈니스 로직 분리)
│   ├── lib/                          유틸리티 (Firestore, Sentry 초기화 등)
│   └── __tests__/                    단위 테스트 (Vitest)
├── functions/                        Cloud Functions (TypeScript ESM)
├── e2e/                              E2E 테스트 (Playwright)
├── scripts/                          자동화 및 유틸리티 스크립트 모음
├── tests/                            보안 규칙 등 설정 테스트
└── .github/workflows/                CI/CD 파이프라인
```

---

## Cloud Functions 핵심 목록

전체 함수 목록은 `functions/src/index.ts` 참고. 아래는 핵심 목록:

| 함수명 | 용도 |
|--------|------|
| `sendAdminNotice` | 관리자 공지 FCM 전송 |
| `sendApprovalEmail` | 기관 승인 이메일 발송 (서버사이드) |
| `sendManualApprovalAlimtalk` | 수동 승인 시 알림톡 발송 |
| `disableUser` / `restoreUser` | 사용자 비활성화 및 복원 로직 |
| `joinOrganization` | 초대 코드로 기관 가입 (권한 처리) |
| `backupFirestore` | (스케줄) 매주 일요일 03:00 KST Firestore 전체 백업 |
| `autoPurgeOrgs` | (스케줄) 매주 일요일 04:00 KST soft delete 30일 경과 기관 영구 삭제 |
| `purgeOrganization` | 기관 영구 삭제 (슈퍼관리자 전용) — 기관의 모든 도메인 데이터까지 정리 |
| `cleanupUserReferences` | (트리거) users 문서 삭제 시 반별매칭·이용자 담당 목록에서 uid 정리 |
| `auditOrphanReferences` | (스케줄) 매주 화요일 05:00 KST 고아 참조 탐지 → Discord 알림 (쓰기 없음) |

---

## 더 읽을거리

| 문서 | 내용 |
|------|------|
| `AI_RULES.md` | 반드시 지키는 두 규칙 — 데이터 안전 파싱(Zod), 인증 오류를 로그아웃으로 처리하지 않기 |
| `.agent/rules/` | 코딩 규칙, 역할별 권한, Firestore 보안 규칙, 다시 들여오면 안 되는 것 목록 |
| `docs/decisions/` | 아키텍처 결정 기록과 알려진 기술 부채 |
| `OPERATIONS.md`, `ROLLBACK.md` | 배포·장애 대응 절차 |

---

## 라이선스

[MIT](LICENSE) © 2026 소셜프리즘 (dreamworker0)
