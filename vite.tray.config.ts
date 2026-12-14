import { resolve } from 'node:path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { repoRoot, trayCsp, trayGuard } from './scripts/trayBuild';

// 트레이 앱(Electron 이 app://daifugo/tray.html 로 여는 정적 파일 한 벌)의 빌드 설정. 웹 설정(vite.config.ts)과 따로 둠
// - VitePWA 없음, publicDir false: public/ 의 PWA 자원과 아이콘이 복사돼 들어오지 않게 함
// - trayGuard: 웹 전용 모듈이 들어오면 빌드가 실패함. plugins 의 훅은 워커 하위 빌드를 못 보므로 worker.plugins 에도 넣음
// - trayCsp: CSP meta, tray-build.json, 출력 검사. 워커 번들마다 돌면 안 되므로 worker.plugins 에는 넣지 않음
// root 와 진입은 이 파일 위치에서 절대 경로로 풂(실행 위치와 무관하게 같은 판정)
// emptyOutDir 은 적지 않음(기본값은 루트 밖 outDir 를 비우지 않는 보호가 있음)
const root = repoRoot(import.meta.url);

export default defineConfig({
  root,
  base: './',
  publicDir: false,
  plugins: [react(), trayGuard(root), trayCsp()],
  worker: { format: 'es', plugins: () => [trayGuard(root)] },
  build: { outDir: 'dist-tray', rollupOptions: { input: resolve(root, 'tray.html') } },
});
