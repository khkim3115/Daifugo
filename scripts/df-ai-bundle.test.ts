// df-ai 묶음(배포본과 같은 빌드)을 가짜 Deno, fetch 로 돌려 봄: CORS, 키를 어느 헤더로 어디에 보내는지
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { beforeAll, describe, expect, it } from 'vitest';
import { initRound } from '../src/core/round';
import { DAIFUGO } from '../src/core/rules';
import { cards } from '../src/core/testkit';
import { botViewFromRound } from '../src/engine/botTurn';

const ROOM = '0b7f2c1e-4d5a-4f7b-9c2e-1a2b3c4d5e6f';
const API = 'https://project.example';
const PUB = 'pub-key-for-test';
const SECRET = 'secret-key-for-test';
const ORIGIN = 'https://khkim3115.github.io';

let code = '';
beforeAll(async () => {
  const res = await build({
    entryPoints: [fileURLToPath(new URL('../supabase/functions/df-ai/index.ts', import.meta.url))],
    bundle: true,
    format: 'esm',
    platform: 'neutral',
    target: 'es2022',
    write: false,
  });
  code = res.outputFiles[0].text;
});

interface Sent {
  url: string;
  headers: Record<string, string>;
  body: unknown;
}

/** 묶음을 띄우고 요청 처리기를 돌려줌. fetch 는 PostgREST 흉내 */
function boot(env: Record<string, string>, reply: (fn: string, body: any) => unknown) {
  let handler: ((req: Request) => Promise<Response>) | null = null;
  const sent: Sent[] = [];
  const fakeDeno = {
    env: { get: (k: string) => env[k] },
    serve: (h: (req: Request) => Promise<Response>) => {
      handler = h;
    },
  };
  const fakeFetch = async (url: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body));
    sent.push({ url, headers: init.headers as Record<string, string>, body });
    const fn = url.slice(`${API}/rest/v1/rpc/`.length);
    return new Response(JSON.stringify(reply(fn, body)), { status: 200 });
  };
  new Function('Deno', 'fetch', code)(fakeDeno, fakeFetch);
  if (!handler) throw new Error('Deno.serve 를 부르지 않음');
  return { handler: handler as (req: Request) => Promise<Response>, sent };
}

const ENV = {
  SUPABASE_URL: API,
  SUPABASE_PUBLISHABLE_KEYS: JSON.stringify({ default: PUB }),
  SUPABASE_SECRET_KEYS: JSON.stringify({ default: SECRET }),
};

const view = () => botViewFromRound(initRound(DAIFUGO, ['D3 H5 H6 H7', 'C4 C9', 'S4 S10'].map(cards), 1, null), 0, 'normal', 41);

const post = (headers: Record<string, string>, body: unknown) =>
  new Request('https://fn.example/df-ai', { method: 'POST', headers: { Origin: ORIGIN, ...headers }, body: JSON.stringify(body) });

describe('df-ai 묶음', () => {
  it('허용한 주소의 preflight 는 204 와 CORS 헤더', async () => {
    const { handler } = boot(ENV, () => null);
    const res = await handler(new Request('https://fn.example/df-ai', { method: 'OPTIONS', headers: { Origin: ORIGIN } }));
    expect(res.status).toBe(204);
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe(ORIGIN);
  });

  it('회원 확인은 호출자 JWT 와 publishable 키, 봇 RPC 는 비밀 키를 apikey 헤더로만 보냄', async () => {
    const { handler, sent } = boot(ENV, (fn) => (fn === 'df_is_member' ? true : fn === 'df_bot_view' ? view() : true));
    const res = await handler(post({ Authorization: 'Bearer user-jwt' }, { room_id: ROOM }));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ acted: true });
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe(ORIGIN);
    expect(sent.map((s) => s.url)).toEqual([`${API}/rest/v1/rpc/df_is_member`, `${API}/rest/v1/rpc/df_bot_view`, `${API}/rest/v1/rpc/df_bot_act`]);
    expect(sent[0].headers).toMatchObject({ apikey: PUB, Authorization: 'Bearer user-jwt' });
    for (const s of sent.slice(1)) {
      expect(s.headers.apikey).toBe(SECRET);
      expect(s.headers.Authorization).toBeUndefined();
    }
    expect(sent[0].body).toEqual({ p_room: ROOM });
    expect(sent[2].body).toMatchObject({ p_room: ROOM, p_version: 41, p_seat: 0, p_type: 'play' });
  });

  it('비회원이면 403 이고 비밀 키 호출이 없음', async () => {
    const { handler, sent } = boot(ENV, () => false);
    const res = await handler(post({ Authorization: 'Bearer user-jwt' }, { room_id: ROOM }));
    expect(res.status).toBe(403);
    expect(sent).toHaveLength(1);
  });

  it('키가 없으면 500 이고 아무 데도 보내지 않음', async () => {
    const { handler, sent } = boot({ SUPABASE_URL: API }, () => true);
    const res = await handler(post({ Authorization: 'Bearer user-jwt' }, { room_id: ROOM }));
    expect(res.status).toBe(500);
    expect(sent).toHaveLength(0);
  });

  it('POST 가 아니면 405', async () => {
    const { handler } = boot(ENV, () => true);
    expect((await handler(new Request('https://fn.example/df-ai', { method: 'GET' }))).status).toBe(405);
  });
});
