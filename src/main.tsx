/**
 * main.tsx — 경량 진입점
 *
 * Firebase Auth 상태만 최소한으로 확인한 뒤, 인증 여부에 따라
 * 서로 다른 엔트리포인트를 동적으로 로드한다.
 *
 * - 인증 사용자: appEntry.tsx  (전체 앱 — AuthProvider, Sentry 등 포함)
 * - 비인증 사용자: lightEntry.tsx (Landing/Login만 — 경량)
 *
 * 이를 통해 비인증 사용자의 초기 번들 크기를 ~300KB 절감하여
 * Lighthouse Performance 점수를 개선한다.
 */

// Zod v4 JIT 비활성화 — CSP script-src 'unsafe-eval' 위반 방지
// 반드시 다른 모듈(스키마 정의 등)이 로드되기 전에 실행되어야 함
import { z } from 'zod';
z.config({ jitless: true });

import { onAuthStateChanged } from 'firebase/auth';
import { auth, authReady } from './lib/firebaseAuth';
import './index.css';

// PWA beforeinstallprompt 이벤트 전역 캡처
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  window.deferredPrompt = e;
});

// --- 앱 진입점: 초대 코드 등 중요 URL 파라미터 우선 캡처 ---
// React Router나 기타 로직이 실행되어 URL이 변경되기 전에 가장 먼저 가로채어 보관함
const params = new URLSearchParams(window.location.search);
const inviteCode = params.get('code');
if (inviteCode) {
  // 공백 제거, 대문자 변환 후 최대 6자리 추출
  const cleanCode = inviteCode.replace(/\s/g, '').toUpperCase().slice(0, 6);
  if (cleanCode) {
    localStorage.setItem('pendingInviteCode', cleanCode);
  }
  params.delete('code');
  const newUrl = params.toString()
    ? `${window.location.pathname}?${params}`
    : window.location.pathname;
  window.history.replaceState({}, '', newUrl);
}
// --------------------------------------------------------

// 로딩 표시 (Auth 상태 확인 중)
// 다크 여부는 useThemeStore 의 getInitialTheme 과 같은 규칙으로 정한다(저장된 'theme-preference' 우선,
// 없으면 시스템 설정). 시스템 설정만 보면 OS 와 다른 테마를 고른 사용자는 첫 화면이 번쩍인다.
const bootDark = (() => {
  try {
    const stored = localStorage.getItem('theme-preference');
    if (stored === 'dark' || stored === 'light') return stored === 'dark';
  } catch { /* 사생활 보호 모드 등에서 localStorage 접근이 막힐 수 있다 */ }
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false;
})();
const root = document.getElementById('root')!;
root.innerHTML = `
  <div class="boot-splash${bootDark ? ' boot-splash--dark' : ''}" role="status" aria-live="polite">
    <div style="text-align:center">
      <div class="boot-splash-spinner"></div>
      <p class="boot-splash-text">로딩 중...</p>
    </div>
  </div>
  <style>
    /* 브랜드 색(index.css @theme 의 surface-50·primary-400·surface-500)과 LoadingScreen 에 맞춘다.
       예전 인디고 그라데이션은 테마 전환 뒤 남은 색이라 첫 화면마다 다른 색이 번쩍였다. */
    .boot-splash{min-height:100vh;display:flex;align-items:center;justify-content:center;background:#FFF9F2}
    .boot-splash-spinner{width:48px;height:48px;border:3px solid rgba(244,120,85,.25);border-top-color:#F47855;border-radius:50%;margin:0 auto 16px}
    /* '동작 줄이기'를 켠 사용자에게는 돌리지 않는다. 멈춘 고리와 '로딩 중...' 글자가 상태를 알려 준다. */
    @media (prefers-reduced-motion: no-preference){.boot-splash-spinner{animation:spin 1s linear infinite}}
    .boot-splash-text{color:#7E6959;font-family:system-ui,sans-serif;font-size:14px}
    .boot-splash--dark{background:#120E0C}.boot-splash--dark .boot-splash-text{color:#AA9481}
    @keyframes spin{to{transform:rotate(360deg)}}
  </style>
`;

// 기존 SW가 있으면 즉시 업데이트 체크 (구버전 캐시 방지)
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.ready.then((reg) => {
    reg.update().catch(() => { /* 네트워크 에러 무시 */ });
  });
  // 새 SW가 활성화되면 자동 새로고침 (배포 후 즉시 반영)
  let refreshing = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!refreshing) {
      refreshing = true;
      window.location.reload();
    }
  });
}

// persistence 설정 완료를 기다린 뒤 Auth 상태 확인
authReady.then(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
        unsubscribe();

        if (user && !user.isAnonymous) {
            // 인증 사용자 → 전체 앱 로드
            const { renderFullApp } = await import('./appEntry');
            renderFullApp();
        } else {
            // 비인증 사용자 → 경량 앱 로드
            const { renderLightApp } = await import('./lightEntry');
            renderLightApp();
        }
    });
});
