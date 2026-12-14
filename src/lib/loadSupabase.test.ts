import { describe, expect, it, vi } from 'vitest';
import { createSupabaseLoader } from './loadSupabase';

describe('Supabase 동적 로더', () => {
  it('약속을 하나만 만들어 나눠 씀', async () => {
    const importer = vi.fn(async () => ({}) as never);
    const load = createSupabaseLoader(importer);
    await Promise.all([load(), load(), load()]);
    expect(importer).toHaveBeenCalledTimes(1);
  });

  it('실패하면 비워 두어 다시 시도함', async () => {
    let n = 0;
    const load = createSupabaseLoader(async () => {
      if (n++ === 0) throw new Error('offline');
      return {} as never;
    });
    await expect(load()).rejects.toThrow('client load failed');
    await expect(load()).resolves.toEqual({});
  });
});
