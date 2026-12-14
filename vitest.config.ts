import { defineConfig } from 'vitest/config';

// node 환경 시험만 둠. React 렌더 시험은 없음
export default defineConfig({
  // .env* 를 읽지 않음(없는 폴더를 가리킴). 스토어 시험의 Supabase mock 이 새도 실서버로 요청이 나가지 않게 함
  envDir: 'node_modules/.vitest-no-env',
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts', 'scripts/**/*.test.ts', 'desktop/lib/**/*.test.ts'],
  },
});
