import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// base: 상대 경로라 GitHub Pages 하위 경로(/Daifugo/) 게시에서도 그대로 동작함
export default defineConfig({
  base: './',
  plugins: [react()],
  worker: { format: 'es' },
});
