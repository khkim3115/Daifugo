// 단위 시험은 .env* 를 읽지 않음(vitest.config.ts 의 envDir). mock 이 새도 공유 Supabase 로 요청이 나가지 않게 함
import { describe, expect, it } from 'vitest';
import { SUPABASE_ANON_KEY, SUPABASE_URL, isSupabaseConfigured } from './env';

describe('시험 환경', () => {
  it('단위 시험은 .env.local 의 Supabase 값을 보지 않음', () => {
    expect(SUPABASE_URL).toBeFalsy();
    expect(SUPABASE_ANON_KEY).toBeFalsy();
    expect(isSupabaseConfigured).toBe(false);
  });
});
