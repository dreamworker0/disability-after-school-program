---
name: handle-inapp-browser
description: 카카오톡, 페이스북 등 인앱 브라우저 감지 시 앱스킴(Intent)을 통한 외부 브라우저 이탈 유도 로직 가이드
---

# 인앱 브라우저 최적화 & 외부 브라우저 이탈 유도 스킬

카카오톡, 네이버 밴드, 페이스북, 인스타그램 등의 인앱 브라우저에서는 파일 다운로드(엑셀, PDF)가 차단되거나, 구글 로그인이 정상적으로 이뤄지지 않거나, Firebase 인증 상태가 유실되는 등 다양한 호환성 문제가 발생합니다.
따라서 **최상단(App.tsx 혹은 인증 가드 레벨)**에서 이를 감지하여 안전한 외부 브라우저(Chrome, Safari 등)로 유도해야 합니다.

## 1. 인앱 브라우저 감지 로직

사용자의 `User-Agent`를 기반으로 현재 환경이 인앱 브라우저인지 식별합니다.

### 권장 유틸 함수 (`src/utils/browser.ts`)

```typescript
export const isInAppBrowser = (): boolean => {
  if (typeof window === 'undefined') return false;
  
  const ua = navigator.userAgent.toLowerCase();
  
  // 대표적인 인앱 브라우저 키워드 식별
  const inAppKeywords = [
    'kakaotalk', 'kakaostory', 
    'fb_iab', 'fban', 'fbav', 'instagram', // Facebook, Instagram
    'naver', 'daum',
    'twitter',
    'line'
  ];
  
  return inAppKeywords.some(keyword => ua.includes(keyword));
};

// 특정 OS 환경 판별 (Intent 스킴 구분을 위해 필요)
export const isIOS = (): boolean => {
  return /ipad|iphone|ipod/.test(navigator.userAgent.toLowerCase());
};

export const isAndroid = (): boolean => {
  return /android/.test(navigator.userAgent.toLowerCase());
};
```

## 2. 외부 브라우저 호출 (Intent 스킴 / URL 변경)

Android는 `intent://` 스킴을 사용하여 외부 브라우저 호출이 가능하지만, iOS는 우회 로직이 제한적일 수 있으므로 사용자에게 "사파리(Safari)로 열기"를 안내하는 모달을 띄우는 것이 좋습니다.

### 최상단 방어 로직 패턴 (`src/App.tsx` 또는 `AuthGuard.tsx`)

```tsx
import { useEffect, useState } from 'react';
import { isInAppBrowser, isAndroid, isIOS } from '@/utils/browser';

const InAppBrowserGuard = ({ children }) => {
  const [isInApp, setIsInApp] = useState(false);

  useEffect(() => {
    if (isInAppBrowser()) {
      setIsInApp(true);
      const targetUrl = window.location.href;
      
      if (isAndroid()) {
        // 안드로이드: Chrome 브라우저로 강제 우회 시도
        // intent: URL 구조를 통해 브라우저 열기 유도
        const intentUrl = `intent://${targetUrl.replace(/https?:\/\//i, '')}#Intent;scheme=https;package=com.android.chrome;end`;
        window.location.href = intentUrl;
      }
    }
  }, []);

  if (isInApp) {
    // 안드로이드 강제 우회가 실패했거나, iOS인 경우 안내 화면 렌더링
    return (
      <div className="flex flex-col items-center justify-center min-h-screen p-4 text-center">
        <h1 className="text-xl font-bold mb-4">지원하지 않는 브라우저입니다</h1>
        <p className="mb-4">
          원활한 기능 사용(다운로드, 로그인 등)을 위해<br />
          우측 상단 <strong>⋮</strong> 버튼을 눌러<br />
          <strong>'다른 브라우저로 열기(Safari/Chrome)'</strong>를 선택해주세요.
        </p>
        <div className="bg-gray-100 p-3 rounded text-sm w-full break-all">
          현재 주소: {window.location.href}
        </div>
      </div>
    );
  }

  return <>{children}</>;
};

export default InAppBrowserGuard;
```

## 3. 적용 가이드

1. **다운로드/인증 관련 문제 발생 시:** 해당 에러가 인앱 브라우저에서 발생했는지 먼저 Sentry User-Agent 로그 등을 통해 파악합니다.
2. **App.tsx 최상단에 Guard 적용:** 앱의 특정 페이지만 차단할 경우 로그인이 풀리는 이슈 등이 여전할 수 있으므로, 앱 최상단 렌더링을 차단하는 것을 원칙으로 합니다.
3. **사용자 경험(UX) 안내 추가:** 무작정 앱 작동을 멈추기보다 어떻게 우회 브라우저로 진입할 수 있는지 이미지를 동반하여 설명해주면 좋습니다.
