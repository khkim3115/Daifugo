// df-ai: 온라인 봇 한 수(Supabase Edge Function 진입점). 처리 순서는 src/engine/botHandler.ts
// 배포본은 npm run build:ai 로 이 파일과 src 를 한 파일(dist/index.js)로 묶은 것
// 키: 플랫폼이 넣어 주는 SUPABASE_PUBLISHABLE_KEYS, SUPABASE_SECRET_KEYS 의 default. 값을 코드와 문서에 두지 않음.
// 비밀 키는 rpc/df_bot_view, rpc/df_bot_act 에만 쓰고 apikey 헤더로만 보냄(새 키는 JWT 가 아님)
import { type BotActArgs, type BotDeps, corsHeaders, handleBotRequest } from '../../../src/engine/botHandler';
import type { BotView } from '../../../src/engine/botTurn';

declare const Deno: {
  env: { get(name: string): string | undefined };
  serve(handler: (req: Request) => Response | Promise<Response>): unknown;
};

const API = Deno.env.get('SUPABASE_URL') ?? '';

/** 이름 붙은 키 묶음(JSON)에서 default */
function defaultKey(envName: string): string {
  try {
    return (JSON.parse(Deno.env.get(envName) ?? '{}') as Record<string, string>).default ?? '';
  } catch {
    return '';
  }
}

const PUBLISHABLE = defaultKey('SUPABASE_PUBLISHABLE_KEYS');
const SECRET = defaultKey('SUPABASE_SECRET_KEYS');

async function rpc<T>(fn: string, body: unknown, headers: Record<string, string>): Promise<T> {
  const res = await fetch(`${API}/rest/v1/rpc/${fn}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`${fn} ${res.status}: ${text.slice(0, 200)}`);
  return (text ? JSON.parse(text) : null) as T;
}

const deps: BotDeps = {
  // 호출자 JWT 는 PostgREST 가 검증함. 토큰이 틀리거나 회원이 아니면 false
  isMember: async (auth, roomId) => {
    try {
      return (await rpc<boolean>('df_is_member', { p_room: roomId }, { apikey: PUBLISHABLE, Authorization: auth })) === true;
    } catch {
      return false;
    }
  },
  view: (roomId) => rpc<BotView | null>('df_bot_view', { p_room: roomId }, { apikey: SECRET }),
  act: (args: BotActArgs) => rpc<boolean>('df_bot_act', args, { apikey: SECRET }),
  seed: () => crypto.getRandomValues(new Uint32Array(1))[0],
};

function json(status: number, body: unknown, headers: Record<string, string>): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...headers, 'Content-Type': 'application/json' } });
}

Deno.serve(async (req) => {
  const cors = corsHeaders(req.headers.get('Origin'));
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  if (req.method !== 'POST') return json(405, { error: 'method not allowed' }, cors);
  if (!API || !PUBLISHABLE || !SECRET) {
    console.error('df-ai: SUPABASE_URL, SUPABASE_PUBLISHABLE_KEYS, SUPABASE_SECRET_KEYS 중 없는 값이 있음');
    return json(500, { error: 'server not configured' }, cors);
  }
  let roomId: unknown;
  try {
    roomId = ((await req.json()) as { room_id?: unknown }).room_id;
  } catch {
    roomId = undefined;
  }
  const res = await handleBotRequest({ roomId, auth: req.headers.get('Authorization') }, deps);
  if (res.status >= 500) console.error('df-ai:', res.body.error);
  return json(res.status, res.body, cors);
});
