import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { repoRoot, webGuard } from './scripts/trayBuild';

// base: 상대 경로라 GitHub Pages 하위 경로(/Daifugo/) 게시에서도 그대로 동작함
// vite-plugin-pwa 0.21 은 Vite 6 까지만 지원함. Vite 메이저를 올릴 때 함께 확인
// webGuard: 트레이 모듈이 웹 빌드에 들어오면 실패함(빌드에서만). plugins 는 워커 하위 빌드를 못 보므로 worker.plugins 에도 넣음
const root = repoRoot(import.meta.url);

export default defineConfig({
  base: './',
  plugins: [
    react(),
    webGuard(root),
    VitePWA({
      // 서비스 워커 등록은 src/ui/PwaStatus.tsx 한 곳(새 버전은 사용자가 눌러 적용)
      registerType: 'prompt',
      injectRegister: false,
      includeAssets: ['favicon.ico', 'icon.svg', 'apple-touch-icon-180x180.png'],
      manifest: {
        name: '대부호',
        short_name: '대부호',
        description: '트럼프로 3~6명이 각자 화면에서 하는 계급 카드놀이. 설치하면 혼자 하기는 인터넷 없이도 됩니다.',
        lang: 'ko',
        start_url: '.',
        scope: '.',
        display: 'standalone',
        theme_color: '#0f1f17',
        background_color: '#0f1f17',
        categories: ['games'],
        icons: [
          { src: 'pwa-64x64.png', sizes: '64x64', type: 'image/png' },
          { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: 'maskable-icon-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // AI 워커, Supabase 청크까지 미리 받아 둠. 혼자 하기는 오프라인에서도 됨
        globPatterns: ['**/*.{js,css,html,ico,png,svg,woff,woff2}'],
        cleanupOutdatedCaches: true,
        clientsClaim: true,
        navigateFallback: 'index.html',
      },
      // dev 에서는 서비스 워커를 끔. 설치, 오프라인은 build + preview 로 확인
      devOptions: { enabled: false },
    }),
  ],
  worker: { format: 'es', plugins: () => [webGuard(root)] },
});
