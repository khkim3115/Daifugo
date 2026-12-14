// 무작위 대국으로 보는 불변식: 카드 보존, 판이 끝남, 순위가 1~n 순열, 낼 수 있는 행동이 늘 있음
import { describe, expect, it } from 'vitest';
import { newDeck, shuffle } from './cards';
import { legalPlays } from './play';
import { mulberry32 } from './rng';
import { type RoundState, applyExchange, applyPass, applyPlay, startRound } from './round';
import { DAIFUGO, DAIFUGO_ALL, EASY, type RuleConfig } from './rules';

function playRound(config: RuleConfig, n: number, roundNo: number, prev: number[] | null, rand: () => number) {
  let s: RoundState = startRound({
    config,
    n,
    roundNo,
    deck: shuffle(newDeck(), rand),
    firstSeat: Math.floor(rand() * n),
    prevPlaces: prev,
  });
  const played: number[] = [];
  const check = () => {
    const all = [...s.hands.flat(), ...played].sort((a, b) => a - b);
    // 대부호 몰락은 손패를 버리므로 보존 대상에서 뺌
    expect(new Set(all).size).toBe(all.length);
  };
  for (const e of s.exchanges) {
    const hand = s.hands[e.rich];
    const pick = shuffle(hand, rand).slice(0, e.count);
    s = applyExchange(s, e.rich, pick);
  }
  let steps = 0;
  while (s.phase === 'play') {
    expect(++steps).toBeLessThan(2000);
    const seat = s.turn;
    expect(s.places[seat]).toBe(null);
    const plays = legalPlays(s.hands[seat], s, config);
    if (!s.floor) expect(plays.length).toBeGreaterThan(0);
    const passIt = s.floor && (plays.length === 0 || rand() < 0.3);
    if (passIt) {
      s = applyPass(s, seat).state;
    } else {
      const p = plays[Math.floor(rand() * plays.length)];
      played.push(...p.cards);
      s = applyPlay(s, seat, p).state;
    }
    check();
  }
  expect(s.phase).toBe('done');
  expect([...(s.places as number[])].sort((a, b) => a - b)).toEqual(Array.from({ length: n }, (_, i) => i + 1));
  return s.places as number[];
}

describe('무작위 대국 불변식', () => {
  for (const [name, config] of [
    ['쉬운 규칙', EASY],
    ['대부호 규칙', DAIFUGO],
    ['추가 룰 전부', DAIFUGO_ALL],
  ] as const) {
    it(`${name}: 3~6명, 4판씩`, () => {
      const rand = mulberry32(12345);
      for (let n = 3; n <= 6; n++) {
        for (let game = 0; game < 15; game++) {
          let prev: number[] | null = null;
          for (let r = 1; r <= 4; r++) prev = playRound(config, n, r, prev, rand);
        }
      }
    });
  }
});
