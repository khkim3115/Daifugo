// 온라인 서버 설정 여부. Supabase 클라이언트를 불러오지 않고도 화면이 확인할 수 있게 따로 둠

export const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL;
export const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY;

/** 환경변수가 들어왔는지(없으면 온라인 화면을 끔) */
export const isSupabaseConfigured = Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);
