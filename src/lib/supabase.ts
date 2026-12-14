// Supabase 클라이언트와 익명 세션. 온라인에서만 씀(혼자 하기는 네트워크가 필요 없음)
// anon 키는 공개용이고 보안은 DB 의 RLS 와 SECURITY DEFINER RPC 가 맡음

import { createClient } from '@supabase/supabase-js';
import { SUPABASE_ANON_KEY, SUPABASE_URL, isSupabaseConfigured } from './env';

export { isSupabaseConfigured };

export const supabase = createClient(SUPABASE_URL ?? 'http://localhost', SUPABASE_ANON_KEY ?? 'public-anon-key', {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
});

let sessionPromise: Promise<string | null> | null = null;

/**
 * 익명 로그인 보장(여러 번 불러도 한 번). 세션이 있으면 그 user.id, 없으면 새 익명 가입.
 * 같은 브라우저는 새로고침 뒤에도 같은 user.id 라 같은 자리로 다시 붙음
 */
export function ensureAnonSession(): Promise<string | null> {
  if (!isSupabaseConfigured) return Promise.resolve(null);
  if (sessionPromise) return sessionPromise;
  sessionPromise = (async () => {
    const { data: existing } = await supabase.auth.getSession();
    if (existing.session?.user) return existing.session.user.id;
    const { data, error } = await supabase.auth.signInAnonymously();
    if (error) {
      sessionPromise = null;
      throw error;
    }
    return data.user?.id ?? null;
  })();
  return sessionPromise;
}
