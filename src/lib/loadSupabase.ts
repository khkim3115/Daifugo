// Supabase 클라이언트의 공용 동적 로더. 스토어가 이 모듈의 약속 하나를 나눠 씀(동적 import 를 새로 만들 때도 여기서 받음)
// lib/supabase 는 불러오는 순간 클라이언트를 만듦. 첫 화면 번들에 넣지 않고 이 모듈만 그 import 를 쥠

type SupabaseModule = typeof import('./supabase');

/** 약속을 하나만 만들어 나눠 씀. 못 불러오면 비워 두어 다음 호출이 다시 시도함 */
export function createSupabaseLoader(importer: () => Promise<SupabaseModule>): () => Promise<SupabaseModule> {
  let mod: Promise<SupabaseModule> | null = null;
  return () =>
    (mod ??= importer().catch(() => {
      mod = null;
      throw new Error('client load failed');
    }));
}

export const loadSupabase = createSupabaseLoader(() => import('./supabase'));
