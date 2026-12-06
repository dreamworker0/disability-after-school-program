# 🤝 장애청소년 방과후 교실 기록관리 시스템

사회복지기관·비영리단체를 위한 **장애청소년 방과후 교실 활동계획·기록 관리 웹 애플리케이션 (PWA)**

> **서비스 URL**: [disability-after-school.web.app](https://disability-after-school.web.app) (Firebase 프로젝트: `disability-after-school`)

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
* **Core**: Vite 8 + React 19 + TypeScript 5.9
* **상태 관리**: Zustand (글로벌 UI 상태)
* **스타일링**: TailwindCSS v4 (반응형, 다크 모드)
* **품질 관리**: Vitest (단위 테스트), Playwright (E2E 테스트)
* **모니터링**: Sentry (`@sentry/react`)

### 백엔드 & 인프라
* **인증**: Firebase Auth (Google 로그인 전용)
* **데이터베이스**: Cloud Firestore (실시간 구독 + 하이브리드 캐시)
* **서버리스**: Cloud Functions for Firebase (TypeScript ESM, Node.js 22)
* **호스팅**: Firebase Hosting
* **모니터링 & AI**: Sentry (`@sentry/node`), Google GenAI (`@google/genai`)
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

- **Node.js 22 LTS** (필수)
- Firebase CLI (`npm i -g firebase-tools`)
- `fnm use 22`로 Node 버전 전환 권장

### 설치 및 환경 설정

```bash
# 1. 의존성 설치
npm install
cd functions && npm install && cd ..

# 2. Git 프리커밋 훅 (Husky & Commitlint) 설치
npm run prepare
```

### 환경변수 설정

루트에 `.env` 파일 생성:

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

`functions/.env` 파일 — **비밀이 아닌 설정만** 여기에 둔다:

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
GEMINI_API_KEY        # OCR·AI (ocrDocument, askAI 등)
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
| `npm run test:e2e` | E2E 테스트 실행 (Playwright) |

### 유틸리티 및 스크립트
| 명령어 | 설명 |
|--------|------|
| `npm run audit` | 보안 감사 및 커스텀 체크 실행 |
| `npm run health` | Cloud Functions 상태 및 헬스 체크 |
| `npm run db-export` | Firestore 주요 데이터 백업 내보내기 |
| `npm run db-seed` | 로컬 에뮬레이터용 더미 데이터 시딩 |

---

## 배포

```bash
# 전체 배포 (프론트 + Functions + Rules)
fnm use 22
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
Disability_Weekly_Activity_Record_Management/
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

## 라이선스

비공개 프로젝트
