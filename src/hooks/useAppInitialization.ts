import { useEffect, useRef } from 'react';
import { useThemeStore } from '../store/useThemeStore';
import { useFontSizeStore } from '../store/useFontSizeStore';
import { useAuth } from './useAuth';
import { useOrientationLock } from './useOrientationLock';
import { updateUser } from '../lib/firestore/users';
import { logger } from '../lib/logger';
import { toast } from '../lib/toast';

export function useAppInitialization() {
  const theme = useThemeStore(state => state.theme);
  const setTheme = useThemeStore(state => state.setTheme);
  const fontSize = useFontSizeStore(state => state.fontSize);
  const { user, userData } = useAuth();
  useOrientationLock();

  // <html>에 dark 클래스 토글 + theme-color 메타 태그 동기화
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }

    // Android 상태바 색상을 테마 배경색과 통일
    const themeColor = theme === 'dark' ? '#020617' : '#f8fafc';
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      meta.setAttribute('content', themeColor);
    }
  }, [theme]);

  // 시스템 설정 변경 감지 (사용자가 수동 설정한 경우 무시)
  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const handler = (e: MediaQueryListEvent) => {
      const stored = localStorage.getItem('theme-preference');
      if (!stored) {
        setTheme(e.matches ? 'dark' : 'light');
      }
    };
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, [setTheme]);

  // <html>에 font-size class 적용
  useEffect(() => {
    const root = document.documentElement;
    // 이전 class 제거
    root.classList.remove('font-small', 'font-normal', 'font-large');
    // 새 class 추가
    root.classList.add(`font-${fontSize}`);
  }, [fontSize]);

  // (오프라인 쓰기는 Firestore 네이티브 영속성으로 처리 — 명시적 큐 인프라는 제거됨)

  // Firestore DB <-> 로컬 테마 상태 양방향 동기화
  const isThemeFirstSynced = useRef(false);

  useEffect(() => {
    if (!user || !userData) {
      isThemeFirstSynced.current = false;
      return;
    }

    // 1. 로그인 직후(초기 1회): DB 테마 정보가 있다면 로컬 스토어에 반영
    if (!isThemeFirstSynced.current && userData.theme) {
      if (userData.theme !== theme) {
        setTheme(userData.theme as 'light' | 'dark');
      }
      isThemeFirstSynced.current = true;
      return;
    }

    // 2. 초기 동기화 이후: 로컬 테마 변경 시 DB에 업데이트
    if (isThemeFirstSynced.current || !userData.theme) {
      if (userData.theme !== theme) {
        updateUser(user.uid, { theme }).catch(err => {
          logger.error('테마 설정 DB 동기화 실패:', err);
          toast.error('테마 설정을 저장하지 못했습니다. 잠시 후 다시 시도해주세요.');
        });
        // 테마가 없던 사용자가 처음 설정한 경우에도 이후엔 동기화된 것으로 간주
        if (!isThemeFirstSynced.current) isThemeFirstSynced.current = true;
      }
    }
  }, [user, userData, theme, setTheme]);

  // 서비스 워커의 알림 클릭 postMessage 수신 → 네비게이션
  useEffect(() => {
    const handler = (event: MessageEvent) => {
      if (event.data?.type === 'NOTIFICATION_CLICK' && event.data?.url) {
        window.location.href = event.data.url;
      }
    };
    navigator.serviceWorker?.addEventListener('message', handler);
    return () => navigator.serviceWorker?.removeEventListener('message', handler);
  }, []);
}
