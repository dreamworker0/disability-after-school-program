/**
 * lightEntry — 비인증 사용자용 경량 엔트리포인트
 *
 * main.tsx에서 Firebase Auth 상태 확인 후 비인증 사용자일 때 동적 import됨.
 * AuthProvider, Firestore 리스너, Sentry 등 무거운 모듈을 제외하고
 * LandingPage, LoginPage, OrgApplicationPage만 포함.
 *
 * 로그인 성공 시 window.location.reload()로 전체 앱(appEntry)으로 전환.
 */
import { StrictMode, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { onAuthStateChanged } from 'firebase/auth';
import { auth } from './lib/firebaseAuth';
import { ToastProviderWrapper } from './hooks/ToastProvider';

import { lazyWithRetry } from './lib/lazyWithRetry';

// 첫 화면(랜딩)만 정적으로 싣고 나머지 공개 페이지는 지연 로드한다.
// 예전에는 전부 정적 import 였고, LoginPage(→ lib/auth)·OrgApplicationPage(→ useOrgApplication)가
// lib/firebase.ts 를 끌고 와 비로그인 첫 방문에도 Firestore·Storage·Functions·App Check 가 함께
// 내려받아졌다 — 'Auth 만 싣는 경량 진입점'이라는 이 파일의 목적이 무너져 있었다.
// (랜딩 안의 문의 모달·설치 안내 분석 이벤트도 같은 이유로 필요할 때만 firebase.ts 를 불러온다)
//
// 서비스 워커는 이 경량 진입점에서 등록하지 않는다(registerSW 는 appEntry 의 UpdatePrompt 에만 있다).
// 등록하면 처음 온 비로그인 방문자도 앱 전체(~1.4MB)를 프리캐시하게 되므로 의도적으로 뺀다(2026-11 결정).
import LandingPage from './components/auth/LandingPage';
import InstallPrompt from './components/common/InstallPrompt';
const LoginPage = lazyWithRetry(() => import('./components/auth/LoginPage'));
const OrgApplicationPage = lazyWithRetry(() => import('./components/auth/OrgApplicationPage'));
const TermsPage = lazyWithRetry(() => import('./components/auth/TermsPage'));
const PrivacyPage = lazyWithRetry(() => import('./components/auth/PrivacyPage'));
const ReleaseNotesPage = lazyWithRetry(() => import('./components/auth/ReleaseNotesPage'));
const FAQPage = lazyWithRetry(() => import('./components/auth/FAQPage'));
import IOSInstallPrompt from './components/common/IOSInstallPrompt';

export function renderLightApp() {
    const rootEl = document.getElementById('root')!;

    const lightRoot = createRoot(rootEl);

    // 로그인 성공 감지 → 전체 앱으로 전환
    const unsubscribe = onAuthStateChanged(auth, (user) => {
        if (user && !user.isAnonymous) {
            unsubscribe();
            // 전체 앱으로 전환 (appEntry 로드)
            import('./appEntry').then(({ renderFullApp }) => {
                // React 공식 unmount로 안전하게 DOM 정리 (innerHTML 직접 조작 금지)
                lightRoot.unmount();
                renderFullApp();
            });
        }
    });

    lightRoot.render(
        <StrictMode>
            <BrowserRouter>
                <ToastProviderWrapper>
                  <Suspense fallback={null}>
                    <Routes>
                        <Route path="/" element={<LandingPage />} />
                        <Route path="/login" element={<LoginPage />} />
                        <Route path="/apply" element={<OrgApplicationPage />} />
                        <Route path="/terms" element={<TermsPage />} />
                        <Route path="/privacy" element={<PrivacyPage />} />
                        <Route path="/release-notes" element={<ReleaseNotesPage />} />
                        <Route path="/faq" element={<FAQPage />} />
                        <Route path="*" element={<Navigate to="/" replace />} />
                    </Routes>
                  </Suspense>
                    <InstallPrompt />
                    <IOSInstallPrompt />
                </ToastProviderWrapper>
            </BrowserRouter>
        </StrictMode>,
    );
}
