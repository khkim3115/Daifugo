// df-ai(Edge Function) 처리 순서. 네트워크 호출은 deps 로 받아 vitest 로 시험함
// 회원 확인은 호출자 JWT 로 PostgREST 가 하고, 봇 손패 읽기와 쓰기는 service_role 전용 RPC 둘만 씀
import type { PlayKind } from '../core/play';
import { type BotView, botMove } from './botTurn';

export interface BotActArgs {
  p_room: string;
  p_version: number;
  p_seat: number;
  p_type: 'play' | 'pass' | 'exchange';
  p_cards: number[] | null;
  p_kind: PlayKind | null;
  p_low: number | null;
}

export interface BotDeps {
  /** 호출자(Authorization 헤더)가 방의 지금 회원인지(rpc/df_is_member) */
  isMember(auth: string, roomId: string): Promise<boolean>;
  /** rpc/df_bot_view. 봇이 할 일이 없으면 null */
  view(roomId: string): Promise<BotView | null>;
  /** rpc/df_bot_act. version 이 바뀌었으면 false */
  act(args: BotActArgs): Promise<boolean>;
  seed(): number;
}

export interface BotResult {
  status: number;
  body: Record<string, unknown>;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** 봇 한 수를 둠. 한 번 호출에 행동 하나 */
export async function handleBotRequest(input: { roomId: unknown; auth: string | null }, deps: BotDeps): Promise<BotResult> {
  const { roomId, auth } = input;
  if (typeof roomId !== 'string' || !UUID.test(roomId)) return { status: 400, body: { error: 'bad room_id' } };
  if (!auth) return { status: 401, body: { error: 'not authenticated' } };
  try {
    if (!(await deps.isMember(auth, roomId))) return { status: 403, body: { error: 'not a member' } };
    const v = await deps.view(roomId);
    if (!v) return { status: 200, body: { acted: false } };
    const m = botMove(v, deps.seed());
    const acted = await deps.act({
      p_room: roomId,
      p_version: v.version,
      p_seat: v.seat,
      p_type: m.type,
      p_cards: m.type === 'pass' ? null : m.cards,
      p_kind: m.type === 'play' ? m.kind : null,
      p_low: m.type === 'play' ? m.low : null,
    });
    return { status: 200, body: { acted } };
  } catch (e) {
    return { status: 500, body: { error: (e as Error).message } };
  }
}

/** 브라우저에서 부를 수 있는 주소(배포본, vite dev, vite preview, 트레이 앱) */
export const ALLOWED_ORIGINS = ['https://khkim3115.github.io', 'http://localhost:5173', 'http://localhost:4173', 'app://daifugo'];

// supabase-js 가 보내는 헤더(@supabase/supabase-js/cors 의 SUPABASE_HEADERS 와 같게 둠)
const ALLOWED_HEADERS = 'authorization, x-client-info, apikey, content-type, x-retry-count, traceparent, tracestate, baggage';

export function corsHeaders(origin: string | null): Record<string, string> {
  const base: Record<string, string> = { Vary: 'Origin' };
  if (!origin || !ALLOWED_ORIGINS.includes(origin)) return base;
  return {
    ...base,
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Headers': ALLOWED_HEADERS,
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
  };
}
