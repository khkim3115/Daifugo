// 온라인 봇: 서버가 주는 view(봇 손패와 공개 정보)로 고른 수가 실제 판에서 규칙에 맞는지
import { describe, expect, it } from 'vitest';
import { newDeck, shuffle } from '../core/cards';
import { legalPlays } from '../core/play';
import { mulberry32 } from '../core/rng';
import { type RoundState, applyAction, initRound, startRound } from '../core/round';
import { DAIFUGO, DAIFUGO_ALL, EASY, type RuleConfig } from '../core/rules';
import { cards } from '../core/testkit';
import type { Difficulty } from './ai';
import { HARD_BUDGET_MS, botMove, botViewFromRound, moveToAction, stateFromBotView } from './botTurn';

/** 무작위로 한 판을 두되 봇 자리는 view 로 고른 수를 진짜 판에 적용함(어긋나면 applyAction 이 예외) */
function playWithBots(config: RuleConfig, n: number, prev: number[] | null, seed: number, levels: Difficulty[]): RoundState {
  const rand = mulberry32(seed);
  let s = startRound({ config, n, roundNo: prev ? 2 : 1, deck: shuffle(newDeck(), rand), firstSeat: Math.floor(rand() * n), prevPlaces: prev });
  for (let guard = 0; s.phase !== 'done'; guard++) {
    expect(guard).toBeLessThan(1000);
    const seat = s.phase === 'exchange' ? s.exchanges.find((e) => e.returned === null)!.rich : s.turn;
    const level = levels[guard % levels.length];
    const view = botViewFromRound(s, seat, level, guard);
    const move = botMove(view, Math.floor(rand() * 1e9));
    s = applyAction(s, moveToAction(move, seat, s)).state;
  }
  return s;
}

describe('봇 view', () => {
  it('봇이 고른 수는 실제 판에서 규칙에 맞음(두 방 규칙, 3~6명, 교환 포함)', () => {
    for (const cfg of [EASY, DAIFUGO, DAIFUGO_ALL]) {
      for (let n = 3; n <= 6; n++) {
        const first = playWithBots(cfg, n, null, 10 * n, ['easy', 'normal']);
        const second = playWithBots(cfg, n, first.places as number[], 10 * n + 1, ['easy', 'normal']);
        expect(second.places.every((p) => p !== null)).toBe(true);
      }
    }
  });

  it('어려움(남의 손패를 view 로 추정해 굴림)도 규칙에 맞음', () => {
    // 굴리기가 무거워 한 설정만
    const first = playWithBots(DAIFUGO_ALL, 4, null, 5, ['hard']);
    playWithBots(DAIFUGO_ALL, 4, first.places as number[], 6, ['hard']);
  });

  it('view 로 만든 판은 내 손패, 남의 장수, 바닥, 순위를 지킴', () => {
    let s = initRound(DAIFUGO, ['C3 C4 C5 D9', 'D3 D4', 'H3 H4 H5'].map(cards), 1, null);
    s = applyAction(s, { type: 'play', seat: s.turn, play: legalPlays(s.hands[s.turn], s, DAIFUGO)[0] }).state;
    const seat = s.turn;
    const v = botViewFromRound(s, seat, 'normal', 7);
    expect(v.version).toBe(7);
    expect(v.status).toBe('playing');
    const t = stateFromBotView(v);
    expect(t.hands[seat]).toEqual(s.hands[seat]);
    expect(t.hands.map((h) => h.length)).toEqual(s.hands.map((h) => h.length));
    expect(t.floor).toEqual(s.floor);
    expect(t.floorOwner).toBe(s.floorOwner);
    expect(t.places).toEqual(s.places);
    expect(t.turn).toBe(s.turn);
    expect(t.config).toEqual(s.config);
    // 남의 손패 카드는 모름
    for (let i = 0; i < 3; i++) if (i !== seat) expect(t.hands[i].every((c) => c === -1)).toBe(true);
  });

  it('나간 카드(gone)는 어느 손패에도 없는 카드', () => {
    let s = initRound(EASY, ['C3 C4 C5', 'D3 D4 S9', 'H3 H4 H5'].map(cards), 1, null);
    s = applyAction(s, { type: 'play', seat: s.turn, play: legalPlays(s.hands[s.turn], s, EASY)[0] }).state;
    const v = botViewFromRound(s, 0, 'hard', 1);
    const inHands = new Set(s.hands.flat());
    expect(v.gone).toEqual(Array.from({ length: 54 }, (_, c) => c).filter((c) => !inHands.has(c)));
  });

  it('교환 view 는 돌려줄 장수를 싣고, 고른 수는 그 장수의 교환', () => {
    const rand = mulberry32(3);
    const s = startRound({ config: EASY, n: 4, roundNo: 2, deck: shuffle(newDeck(), rand), firstSeat: 0, prevPlaces: [1, 2, 3, 4] });
    const v = botViewFromRound(s, 0, 'normal', 1);
    expect(v.status).toBe('exchange');
    expect(v.exchange_count).toBe(2);
    const m = botMove(v, 1);
    expect(m.type).toBe('exchange');
    if (m.type === 'exchange') expect(m.cards).toHaveLength(2);
  });

  it('어려움 봇은 시간 예산을 두고 굴림(Edge Function CPU 한도)', () => {
    const s = startRound({ config: DAIFUGO_ALL, n: 6, roundNo: 1, deck: shuffle(newDeck(), mulberry32(4)), firstSeat: 0, prevPlaces: null });
    let calls = 0;
    const now = () => 1000 * calls++;
    const m = botMove(botViewFromRound(s, s.turn, 'hard', 1), 1, now);
    expect(calls).toBe(2);
    expect(HARD_BUDGET_MS).toBeLessThan(1000);
    expect(() => applyAction(s, moveToAction(m, s.turn, s))).not.toThrow();
  });

  it('계단 수는 고른 가장 낮은 칸(low)을 실음', () => {
    const s = initRound(DAIFUGO, ['D3 H5 H6 H7', 'C4 C9', 'S4 S10'].map(cards), 1, null);
    const m = botMove(botViewFromRound(s, 0, 'normal', 1), 1);
    // 빈 바닥에서 많이 내는 패가 좋으므로 계단 ♥5 ♥6 ♥7
    expect(m).toEqual({ type: 'play', cards: cards('H5 H6 H7'), kind: 'stair', low: 2 });
  });
});
