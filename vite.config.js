import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'
import { visualizer } from 'rollup-plugin-visualizer'
import { ViteImageOptimizer } from 'vite-plugin-image-optimizer'
import { fileURLToPath } from 'url'

const __dirname = fileURLToPath(new URL('.', import.meta.url))

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  // Functions 에뮬레이터 URL에는 프로젝트 ID가 들어간다. 하드코딩하면 주간활동 리포에서
  // 분기한 이 코드베이스가 계속 원본 프로젝트를 가리키므로 .env에서 읽는다.
  const env = loadEnv(mode, __dirname, 'VITE_')
  const emulatorProjectId = env.VITE_FIREBASE_PROJECT_ID || 'demo-afterschool'

  return {
  resolve: {
    alias: {
      '@': __dirname + 'src',
    },
  },
  optimizeDeps: {
    // 동적 import로만 로드되는 의존성은 dev 서버가 늦게 발견해 재최적화 + 전체 리로드를
    // 유발한다(E2E 병렬 실행 중 다른 테스트를 죽임). 시작 시점에 미리 번들한다.
    include: ['@sentry/react', 'browser-image-compression'],
  },
  plugins: [
    tailwindcss(),
    react(),
    ViteImageOptimizer({
      png: { quality: 80 },
      jpeg: { quality: 80 },
      webp: { lossless: true },
      svg: { multipass: true, plugins: [{ name: 'preset-default' }] },
    }),
    mode === 'analyze' && visualizer({
      filename: 'dist/bundle-analysis.html',
      open: false,
      gzipSize: true,
      brotliSize: true,
      template: 'treemap',
    }),
    VitePWA({
      registerType: 'autoUpdate',
      // includeAssets 금지: 아래 globPatterns(svg·png 포함)가 같은 파일을 이미 프리캐시한다.
      // 둘 다 쓰면 이미지 최적화 플러그인이 dist 파일을 재작성할 때 같은 URL이 서로 다른
      // 리비전으로 이중 등록되어 SW가 add-to-cache-list-conflicting-entries로 죽는다 (2026-06-12 장애).
      manifest: false, // public/manifest.json 직접 사용
      strategies: 'injectManifest',
      srcDir: 'src',
      filename: 'sw.ts',
      injectManifest: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff2,webp}'],
        // 특정 라우트/액션에서만 쓰는 무거운 청크는 precache에서 제외하고 sw.ts에서 런타임 캐싱한다.
        // (초기 SW 설치 시 ~2MB 가량의 불필요한 선다운로드 제거 — 모바일/종량제 최적화)
        globIgnores: [
          '**/excel-*.js',
          '**/recharts-*.js',
          '**/xlsx-*.js',
          '**/image-*.js',
          // 바우처 엑셀 파서 워커(~120KB gz) — 바우처 업로드 화면에서만 쓴다. sw.ts 런타임 캐싱으로 처리.
          '**/voucherParser.worker-*.js',
          // 긴급 SW 퍼지 스크립트는 SW 캐시를 거치면 안 된다. SW가 고장 났을 때 쓰는 탈출구라
          // 프리캐시된 옛 버전이 응답하면 PURGE_VER 를 올려도 기존 기기에 닿지 않는다.
          // (HTTP 캐시는 firebase.json 에서 no-cache)
          'sw-purge.js',
          // FCM SW 와 그 템플릿은 브라우저가 SW 로 직접 등록·갱신한다 — 앱 SW 프리캐시 대상이 아니다.
          'firebase-messaging-sw*.js',
        ],
        maximumFileSizeToCacheInBytes: 3 * 1024 * 1024,
      },
    }),
  ],
  server: {
    headers: {
      'Cross-Origin-Opener-Policy': 'same-origin-allow-popups',
    },
    proxy: {
      '/api/holiday': {
        target: `http://127.0.0.1:5001/${emulatorProjectId}/asia-northeast3/holidayProxy`,
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api\/holiday/, ''),
      },
    },
  },
  build: {
    commonjsOptions: {
      include: [/node_modules/],
    },
    reportCompressedSize: true,
    chunkSizeWarningLimit: 500,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('firebase/app') || id.includes('firebase/auth')) {
            return 'firebase-auth';
          }
          if (id.includes('firebase/firestore') || id.includes('firebase/storage')) {
            return 'firebase-db';
          }
          if (id.includes('firebase/messaging')) {
            return 'firebase-messaging';
          }
          if (id.includes('node_modules/react/') || id.includes('node_modules/react-dom/') || id.includes('node_modules/react-router-dom/') || id.includes('node_modules/@remix-run/')) {
            return 'react-vendor';
          }
          if (id.includes('lucide-react') || id.includes('zustand') || id.includes('react-helmet-async')) {
            return 'ui-vendor';
          }
          if (id.includes('xlsx')) {
            return 'xlsx';
          }
          if (id.includes('@sentry/react') || id.includes('@sentry/core') || id.includes('@sentry/utils') || id.includes('@sentry/browser')) {
            return 'sentry';
          }
          if (id.includes('date-fns')) {
            return 'date-fns';
          }
          if (id.includes('recharts')) {
            return 'recharts';
          }
          if (id.includes('exceljs') || id.includes('file-saver')) {
            return 'excel';
          }
          if (id.includes('browser-image-compression')) {
            return 'image';
          }
          if (id.includes('zod')) {
            return 'zod';
          }
        },
      },
    },
  },
  }
})
