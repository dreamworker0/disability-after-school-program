// '/vitest' 엔트리 — vitest 의 expect 에 매처를 등록하고 Assertion 타입도 확장한다.
// (jest-dom 7 부터 루트 엔트리는 vitest 타입을 확장하지 않아 테스트 type-check 가 깨진다)
import '@testing-library/jest-dom/vitest';
import 'jest-axe/extend-expect';
import { vi } from 'vitest';

// Firebase SDK 초기화 오류 방지를 위한 테스트용 가짜 환경 변수 주입
vi.stubEnv('VITE_FIREBASE_API_KEY', 'mock-api-key');
vi.stubEnv('VITE_FIREBASE_AUTH_DOMAIN', 'mock-auth-domain');
vi.stubEnv('VITE_FIREBASE_PROJECT_ID', 'mock-project-id');
vi.stubEnv('VITE_FIREBASE_STORAGE_BUCKET', 'mock-storage-bucket');
vi.stubEnv('VITE_FIREBASE_MESSAGING_SENDER_ID', 'mock-sender-id');
vi.stubEnv('VITE_FIREBASE_APP_ID', 'mock-app-id');
vi.stubEnv('VITE_FIREBASE_MEASUREMENT_ID', 'mock-measurement-id');
vi.stubEnv('VITE_RECAPTCHA_V3_SITE_KEY', 'mock-recaptcha-key');
vi.stubEnv('VITE_APPCHECK_DEBUG_TOKEN', 'mock-appcheck-token');
