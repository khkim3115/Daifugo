// df-ai 처리 순서: 입력 검사, 회원 확인, 봇 view, 수 고르기, df_bot_act
import { describe, expect, it } from 'vitest';
import { initRound } from '../core/round';
import { DAIFUGO } from '../core/rules';
import { cards } from '../core/testkit';
import { type BotActArgs, type BotDeps, corsHeaders, handleBotRequest } from './botHandler';
import { type BotView, botViewFromRound } from './botTurn';

const ROOM = '0b7f2c1e-4d5a-4f7b-9c2e-1a2b3c4d5e6f';
const AUTH = 'Bearer user-jwt';

function view(): BotView {
  const s = initRound(DAIFUGO, ['D3 H5 H6 H7', 'C4 C9', 'S4 S10'].map(cards), 1, null);
  return botViewFromRound(s, 0, 'normal', 41);
}

function deps(over: Partial<BotDeps> = {}) {
  const calls = { member: [] as [string, string][], view: [] as string[], act: [] as BotActArgs[] };
  const d: BotDeps = {
    isMember: async (auth, room) => {
      calls.member.push([auth, room]);
      return true;
    },
    view: async (room) => {
      calls.view.push(room);
      return view();
    },
    act: async (args) => {
      calls.act.push(args);
      return true;
    },
    seed: () => 1,
    ...over,
  };
  return { d, calls };
}

describe('df-ai 처리', () => {
  it('room_id 가 uuid 가 아니면 400, 아무것도 부르지 않음', async () => {
    const { d, calls } = deps();
    for (const roomId of [undefined, 12, 'abc', `${ROOM}x`]) {
      expect((await handleBotRequest({ roomId, auth: AUTH }, d)).status).toBe(400);
    }
    expect(calls.member).toHaveLength(0);
  });

  it('Authorization 이 없으면 401', async () => {
    const { d, calls } = deps();
    expect((await handleBotRequest({ roomId: ROOM, auth: null }, d)).status).toBe(401);
    expect(calls.member).toHaveLength(0);
  });

  it('회원이 아니면 403, 봇 view 를 읽지 않음', async () => {
    const { d, calls } = deps({ isMember: async () => false });
    expect((await handleBotRequest({ roomId: ROOM, auth: AUTH }, d)).status).toBe(403);
    expect(calls.view).toHaveLength(0);
  });

  it('봇이 할 일이 없으면 200 acted false, df_bot_act 를 부르지 않음', async () => {
    const { d, calls } = deps({ view: async () => null });
    const res = await handleBotRequest({ roomId: ROOM, auth: AUTH }, d);
    expect(res).toEqual({ status: 200, body: { acted: false } });
    expect(calls.act).toHaveLength(0);
  });

  it('봇 수를 view 의 version, 자리와 함께 df_bot_act 로 보냄', async () => {
    const { d, calls } = deps();
    const res = await handleBotRequest({ roomId: ROOM, auth: AUTH }, d);
    expect(res).toEqual({ status: 200, body: { acted: true } });
    expect(calls.member).toEqual([[AUTH, ROOM]]);
    expect(calls.act).toEqual([
      { p_room: ROOM, p_version: 41, p_seat: 0, p_type: 'play', p_cards: cards('H5 H6 H7'), p_kind: 'stair', p_low: 2 },
    ]);
  });

  it('늦은 version 이라 df_bot_act 가 false 면 acted false', async () => {
    const { d } = deps({ act: async () => false });
    expect((await handleBotRequest({ roomId: ROOM, auth: AUTH }, d)).body).toEqual({ acted: false });
  });

  it('df_bot_act 가 오류면 500 과 오류 문구', async () => {
    const { d } = deps({
      act: async () => {
        throw new Error('illegal play');
      },
    });
    expect(await handleBotRequest({ roomId: ROOM, auth: AUTH }, d)).toEqual({ status: 500, body: { error: 'illegal play' } });
  });
});

describe('CORS', () => {
  it('배포 주소, 로컬 개발 주소, 트레이 앱 주소만 허용', () => {
    for (const o of ['https://khkim3115.github.io', 'http://localhost:5173', 'http://localhost:4173']) {
      expect(corsHeaders(o)['Access-Control-Allow-Origin']).toBe(o);
    }
    for (const o of [null, 'https://example.com', 'http://localhost:3000']) {
      expect(corsHeaders(o)['Access-Control-Allow-Origin']).toBeUndefined();
    }
  });

  it('트레이 앱 출처에 CORS 헤더를 줌', () => {
    expect(corsHeaders('app://daifugo')['Access-Control-Allow-Origin']).toBe('app://daifugo');
  });

  it('다른 app:// 출처는 안 줌', () => {
    expect(corsHeaders('app://other')['Access-Control-Allow-Origin']).toBeUndefined();
  });

  it('supabase-js 가 보내는 헤더를 허용', () => {
    const allow = corsHeaders('https://khkim3115.github.io')['Access-Control-Allow-Headers'];
    for (const h of ['authorization', 'x-client-info', 'apikey', 'content-type']) expect(allow).toContain(h);
  });
});
