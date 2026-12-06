# 🖼️ 빌드 시 이미지 자동 최적화 가이드

> **목적**: Vite 빌드 시 public/ 및 src/ 내 이미지를 자동 압축하여 번들 크기 및 LCP 개선

---

## 설치

```bash
npm install --save-dev vite-plugin-image-optimizer
```

> `vite-plugin-imagemin`은 유지보수 중단. `vite-plugin-image-optimizer`가 후속 대안.

---

## vite.config.js 설정

```js
import { ViteImageOptimizer } from 'vite-plugin-image-optimizer';

export default defineConfig({
  plugins: [
    // ... 기존 플러그인들
    ViteImageOptimizer({
      png: {
        quality: 80,
      },
      jpeg: {
        quality: 80,
      },
      webp: {
        lossless: true,
      },
      svg: {
        multipass: true,
        plugins: [
          { name: 'preset-default' },
        ],
      },
    }),
  ],
});
```

---

## 현재 이미지 현황

| 파일 | 크기 | 용도 |
|------|------|------|
| `public/og-image.png` | 564KB | SNS 공유 미리보기 |
| `public/icon-*.png` | 다양 | PWA 아이콘 |
| `public/screenshot-*.webp` | 다양 | PWA 설치 스크린샷 |

---

## 기대 효과

- PNG → 20~40% 용량 절감
- SVG → 불필요한 메타데이터 제거
- 빌드 시 자동 실행 (추가 스크립트 불필요)

---

## 참고사항

- 클라이언트 측 업로드 이미지는 `browser-image-compression`으로 별도 처리 중
- Firebase Storage 이미지는 SW에서 `StaleWhileRevalidate` 7일 캐싱 중
- `sharp` (devDependencies에 이미 존재)와 호환
