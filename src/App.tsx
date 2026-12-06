import { Suspense, useEffect } from 'react';
import { Capacitor } from '@capacitor/core';
import { StatusBar, Style } from '@capacitor/status-bar';
import ErrorBoundary from './components/common/ErrorBoundary';
import ConfirmModalHost from './components/common/ConfirmModalHost';
import { lazyWithRetry } from './lib/lazyWithRetry';
import { Routes, Route } from 'react-router-dom';
import { useAuth } from './hooks/useAuth';
import { AuthGuard } from './components/auth/AuthGuard';
import NetworkStatusManager from './components/common/NetworkStatusManager';
import { useAppInitialization } from './hooks/useAppInitialization';

// 레이아웃 (기존)
const SuperAdminLayout = lazyWithRetry(() => import('./components/superAdmin/SuperAdminLayout'));
const AdminLayout = lazyWithRetry(() => import('./components/admin/AdminLayout'));
const EmployeeLayout = lazyWithRetry(() => import('./components/employee/EmployeeLayout'));

// auth 페이지 (lazy 전환 — 번들 최적화)
const LoginPage = lazyWithRetry(() => import('./components/auth/LoginPage'));
const LandingPage = lazyWithRetry(() => import('./components/auth/LandingPage'));
const InviteCodePage = lazyWithRetry(() => import('./components/auth/InviteCodePage'));
const OrgApplicationPage = lazyWithRetry(() => import('./components/auth/OrgApplicationPage'));
const PendingApprovalPage = lazyWithRetry(() => import('./components/auth/PendingApprovalPage'));
const TermsPage = lazyWithRetry(() => import('./components/auth/TermsPage'));
const PrivacyPage = lazyWithRetry(() => import('./components/auth/PrivacyPage'));
const ReleaseNotesPage = lazyWithRetry(() => import('./components/auth/ReleaseNotesPage'));
const FAQPage = lazyWithRetry(() => import('./components/auth/FAQPage'));

// 결제 페이지
const PaymentSuccess = lazyWithRetry(() => import('./components/payment/PaymentSuccess'));
const PaymentFail = lazyWithRetry(() => import('./components/payment/PaymentFail'));

export function LoadingScreen() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-primary-50 via-white to-primary-100 dark:from-surface-950 dark:via-surface-900 dark:to-surface-950">
      <div className="text-center animate-fade-in">
        <div className="w-16 h-16 spinner mx-auto mb-4"></div>
        <p className="text-surface-500 font-medium">로딩 중...</p>
      </div>
    </div>
  );
}

/** 컴포넌트 마운트 에러 캐치용 Fallback (필요시 ErrorBoundary 추가 가능) */
function RouteFallback() {
  const { user, userData } = useAuth();
  
  // 사용자의 권한에 따라 돌아갈 홈 경로 결정
  let homePath = '/';
  if (userData) {
    if (userData.role === 'superAdmin') homePath = '/super-admin';
    else if (userData.role === 'admin') homePath = '/admin';
    else homePath = '/employee';
  } else if (user) {
    homePath = '/invite';
  }

  return (
    <div className="min-h-screen flex flex-col items-center justify-center p-4 text-center bg-surface-50 dark:bg-surface-950">
      <div className="text-4xl mb-4">🧭</div>
      <h2 className="text-xl font-bold text-surface-900 dark:text-surface-100 mb-2">페이지를 찾을 수 없습니다</h2>
      <p className="text-surface-500 dark:text-surface-400 mb-6">
        요청하신 주소가 잘못되었거나, 존재하지 않는 페이지입니다.
      </p>
      <a 
        href={homePath}
        className="px-6 py-2 bg-primary-600 hover:bg-primary-700 text-white font-medium rounded-xl transition-colors shadow-sm"
      >
        홈으로 돌아가기
      </a>
    </div>
  );
}

/** 약관/개인정보 공통 라우트 (모든 인증 상태에서 접근 가능) */
const legalRoutes = [
  <Route key="terms" path="/terms" element={<TermsPage />} />,
  <Route key="privacy" path="/privacy" element={<PrivacyPage />} />,
  <Route key="release-notes" path="/release-notes" element={<ReleaseNotesPage />} />,
  <Route key="faq" path="/faq" element={<FAQPage />} />,
];



export default function App() {
  useAppInitialization();

  useEffect(() => {
    const syncStatusBar = async () => {
      if (Capacitor.isNativePlatform()) {
        try {
          const isDark = document.documentElement.classList.contains('dark');
          await StatusBar.setStyle({ style: isDark ? Style.Dark : Style.Light });
          if (Capacitor.getPlatform() === 'android') {
            await StatusBar.setBackgroundColor({ color: isDark ? '#020617' : '#f8fafc' });
          }
        } catch (err) {
          console.warn('StatusBar sync failed:', err);
        }
      }
    };
    syncStatusBar();
  }, []);


  return (
    <ErrorBoundary>
      <NetworkStatusManager />
      <AppContent />
      <ConfirmModalHost />
    </ErrorBoundary>
  );
}

function AppContent() {
  const { loading } = useAuth();

  if (loading) {
    return <LoadingScreen />;
  }

  return (
    <Suspense fallback={<LoadingScreen />}>
      <Routes>
        {/* Guest 전용 (로그인 시 대시보드로 리다이렉트됨) */}
        <Route path="/" element={<AuthGuard requireGuest><LandingPage /></AuthGuard>} />
        <Route path="/login" element={<AuthGuard requireGuest><LoginPage /></AuthGuard>} />
        
        {/* 기관 가입/생성 (로그인은 했지만 기관이 없거나 등록 중인 상태 허용) */}
        <Route path="/invite" element={<AuthGuard requireAuth><InviteCodePage /></AuthGuard>} />
        <Route path="/apply" element={<AuthGuard requireAuth><OrgApplicationPage /></AuthGuard>} />
        <Route path="/pending" element={<AuthGuard requireAuth><PendingApprovalPage /></AuthGuard>} />

        {/* 역할별 메인 레이아웃 (기관 설정 완료 & 역할 일치 필요) */}
        <Route path="/super-admin/*" element={
          <AuthGuard requireAuth allowedRoles={['superAdmin']}>
            <SuperAdminLayout />
          </AuthGuard>
        } />
        <Route path="/admin/*" element={
          <AuthGuard requireAuth requireOrgSetup allowedRoles={['admin', 'employee']}>
            <AdminLayout />
          </AuthGuard>
        } />
        <Route path="/employee/*" element={
          <AuthGuard requireAuth requireOrgSetup allowedRoles={['admin', 'employee']}>
            <EmployeeLayout />
          </AuthGuard>
        } />


        {/* 결제 완료/실패 공통 라우트 */}
        <Route path="/payment/success" element={<PaymentSuccess />} />
        <Route path="/payment/fail" element={<PaymentFail />} />
        {/* 약관 등 공통 */}
        {legalRoutes}

        {/* Catch-all - 권한에 맞는 대시보드로 자동 리다이렉트 */}
        <Route path="*" element={<RouteFallback />} />
      </Routes>
      

    </Suspense>
  );
}
