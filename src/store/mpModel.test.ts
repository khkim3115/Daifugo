import { describe, expect, it } from 'vitest';
import { canBeat, legalPlays } from '../core/play';
import { cards } from '../core/testkit';
import {
  BOT_DELAY_BACKUP_MS,
  BOT_DELAY_HOST_MS,
  BOT_MAX_TRIES,
  type BotCallTrack,
  EMPTY_BOT_TRACK,
  botCallDone,
  botCallTick,
  type PlayerRow,
  type RoomRow,
  botCallDelay,
  configFromRoom,
  errorText,
  fieldFromRoom,
  isNewerRoom,
  lobbyChatWiped,
  secondsLeft,
} from './mpModel';

const base: RoomRow = {
  id: 'r1',
  code: 'ABCDEF',
  status: 'playing',
  host_id: 'u0',
  rule_mode: 'daifugo',
  opt_suit_lock: true,
  opt_jback: false,
  opt_spade3: true,
  opt_fall: false,
  opt_foul: false,
  rounds_total: 4,
  turn_seconds: 20,
  round_no: 1,
  n_seats: 3,
  turn: 0,
  floor_cards: cards('H5 S5'),
  floor_kind: 'group',
  floor_rank: 2,
  floor_suits: 0b1100,
  floor_owner: 1,
  passed: [false, false, false],
  places: [0, 0, 0],
  revolution: false,
  jback: false,
  lock_suits: null,
  prev_places: null,
  hand_counts: [10, 9, 9],
  deadline: null,
  last_events: [],
  event_seq: 1,
  version: 5,
};

describe('방 행 → 규칙 엔진', () => {
  it('방 규칙과 추가 룰', () => {
    const c = configFromRoom(base);
    expect(c.stairs && c.passLock && c.suitLock && c.spade3).toBe(true);
    expect(c.jBack || c.fall || c.foulFinish).toBe(false);
    expect(configFromRoom({ ...base, rule_mode: 'easy' }).stairs).toBe(false);
  });

  it('바닥 패를 엔진 모양으로 읽어 같은 판정을 함', () => {
    const f = fieldFromRoom(base);
    expect(f.floor).toMatchObject({ kind: 'group', rank: 2, size: 2, suits: 0b1100 });
    const ps = legalPlays(cards('C7 D7 C3'), f, configFromRoom(base));
    expect(ps.every((p) => canBeat(p, f, configFromRoom(base)))).toBe(true);
    expect(ps.map((p) => p.cards)).toEqual([cards('C7 D7')]);
    expect(fieldFromRoom({ ...base, floor_cards: null, floor_kind: null, floor_rank: null }).floor).toBe(null);
  });

  it('늦게 온 옛 스냅샷은 버림', () => {
    expect(isNewerRoom(base, { ...base, version: 4 })).toBe(false);
    expect(isNewerRoom(base, { ...base, version: 6 })).toBe(true);
    expect(isNewerRoom(base, { ...base, id: 'r2', version: 1 })).toBe(true);
    expect(isNewerRoom(null, base)).toBe(true);
  });

  it('대기실에서 누가 나가면 채팅을 다시 읽음 (서버가 대기실 채팅을 지움)', () => {
    const lobby = { ...base, status: 'lobby' as const, event_seq: 3, last_events: [] };
    const left = { ...lobby, event_seq: 4, last_events: [{ type: 'leave', seat: 1 }] };
    expect(lobbyChatWiped(lobby, left)).toBe(true);
    expect(lobbyChatWiped(lobby, { ...left, status: 'playing' as const })).toBe(false);
    expect(lobbyChatWiped(left, { ...left, version: left.version + 1 })).toBe(false);
    expect(lobbyChatWiped(null, left)).toBe(false);
    expect(lobbyChatWiped(lobby, { ...left, id: 'r2' })).toBe(false);
  });

  it('오류 문구', () => {
    expect(errorText('illegal play')).toBe('지금 낼 수 없는 패입니다.');
    expect(errorText('xyz')).toContain('xyz');
  });

  it('남은 시간은 서버 시계 기준', () => {
    const now = Date.parse('2026-12-14T00:00:00Z');
    expect(secondsLeft('2026-12-14T00:00:10Z', 0, now)).toBe(10);
    expect(secondsLeft('2026-12-14T00:00:10Z', 4000, now)).toBe(6);
    expect(secondsLeft('2026-12-14T00:00:10Z', 0, now + 20000)).toBe(0);
    expect(secondsLeft(null, 0, now)).toBe(null);
  });

  it('남은 시간은 제한 시간을 넘지 않음 (기기와 서버 시계가 조금 어긋날 때)', () => {
    const now = Date.parse('2026-12-14T00:00:00Z');
    expect(secondsLeft('2026-12-14T00:01:00.400Z', 0, now, 60)).toBe(60);
    expect(secondsLeft('2026-12-14T00:00:10Z', 0, now, 60)).toBe(10);
    expect(secondsLeft('2026-12-14T00:01:00.400Z', 0, now)).toBe(60.4);
  });
});

describe('봇 차례 df-ai 호출 시점', () => {
  const player = (seat: number, bot: PlayerRow['bot_level']): PlayerRow => ({
    id: `p${seat}`,
    room_id: 'r1',
    user_id: `u${seat}`,
    seat,
    nickname: bot ? `AI ${seat}` : `사람${seat}`,
    is_host: seat === 0,
    left_at: null,
    score: 0,
    history: [],
    bot_level: bot,
  });
  // 자리 0 방장(u0), 1 봇, 2 사람
  const players = [player(0, null), player(1, 'normal'), player(2, null)];

  it('차례가 봇이면 방장은 먼저, 다른 회원은 늦게 부름', () => {
    const r = { ...base, turn: 1 };
    expect(botCallDelay(r, players, 'u0')).toBe(BOT_DELAY_HOST_MS);
    expect(botCallDelay(r, players, 'u2')).toBe(BOT_DELAY_BACKUP_MS);
    expect(BOT_DELAY_HOST_MS).toBeLessThan(BOT_DELAY_BACKUP_MS);
  });

  it('차례가 사람이면 부르지 않음', () => {
    expect(botCallDelay({ ...base, turn: 0 }, players, 'u0')).toBe(null);
    expect(botCallDelay({ ...base, turn: 2 }, players, 'u0')).toBe(null);
  });

  it('교환에서 지난 판 부자 자리에 봇이 있으면 부름(돌려줬는지는 서버가 판단)', () => {
    // 3명: 1등(부자)과 3등이 주고받음. 1등이 자리 1(봇)
    const ex = { ...base, status: 'exchange' as const, turn: null, prev_places: [2, 1, 3] };
    expect(botCallDelay(ex, players, 'u0')).toBe(BOT_DELAY_HOST_MS);
    // 1등이 사람이면 봇은 돌려줄 일이 없음
    expect(botCallDelay({ ...ex, prev_places: [1, 3, 2] }, players, 'u0')).toBe(null);
  });

  it('대기실, 판 결과, 끝난 방은 부르지 않음', () => {
    for (const status of ['lobby', 'round_end', 'finished', 'abandoned'] as const) {
      expect(botCallDelay({ ...base, status, turn: 1 }, players, 'u0')).toBe(null);
    }
  });

  it('봇 RPC 오류 문구', () => {
    expect(errorText('bad level')).toBe('난이도 값이 올바르지 않습니다.');
    expect(errorText('not a bot')).toBe('AI 자리가 아닙니다.');
  });
});

describe('df-ai 호출 기록 (version 마다)', () => {
  const K = 'r1:5';
  /** at 시각까지 0.1초마다 tick 해서 부른 횟수 */
  const run = (t: BotCallTrack, key: string, from: number, to: number, delay: number | null) => {
    let track = t;
    let calls = 0;
    for (let now = from; now <= to; now += 100) {
      const r = botCallTick(track, key, now, delay, 50);
      track = r.track;
      if (r.call) calls++;
    }
    return { track, calls };
  };

  it('처음 본 version 은 지연과 흔들기 뒤 한 번 부르고, 부르는 중에는 다시 안 부름', () => {
    const early = run(EMPTY_BOT_TRACK, K, 0, 900, 900);
    expect(early.calls).toBe(0);
    const due = run(early.track, K, 1000, 5000, 900);
    expect(due.calls).toBe(1);
  });

  it('성공하면 같은 version 은 다시 안 부름', () => {
    const { track } = run(EMPTY_BOT_TRACK, K, 0, 1000, 900);
    const done = botCallDone(track, K, true, 1000);
    expect(run(done, K, 1100, 20000, 900).calls).toBe(0);
  });

  it('실패하면 다시 기다렸다가 부르고, 모두 BOT_MAX_TRIES 번까지', () => {
    let { track } = run(EMPTY_BOT_TRACK, K, 0, 1000, 900);
    let calls = 1;
    for (let now = 1100; now < 60000; now += 100) {
      if (track.busy) track = botCallDone(track, K, false, now);
      const r = botCallTick(track, K, now, 900, 50);
      track = r.track;
      if (r.call) calls++;
    }
    expect(calls).toBe(BOT_MAX_TRIES);
  });

  it('version 이 바뀌면 새로 기다리고, 옛 version 의 결과는 무시함', () => {
    const { track } = run(EMPTY_BOT_TRACK, K, 0, 1000, 900);
    const next = botCallTick(track, 'r1:6', 1100, 900, 50).track;
    expect(next.key).toBe('r1:6');
    expect(botCallDone(next, K, true, 1200)).toEqual(next);
    expect(run(next, 'r1:6', 1200, 2100, 900).calls).toBe(1);
  });

  it('봇이 할 일이 없으면(지연 null) 부르지 않음', () => {
    expect(run(EMPTY_BOT_TRACK, K, 0, 20000, null).calls).toBe(0);
  });
});
