// AI 계약: 늘 규칙에 맞는 행동, 공개 정보만 씀, 난이도 순서(어려움 >= 보통 > 쉬움)
import { describe, expect, it } from 'vitest';
import { newDeck, shuffle } from '../core/cards';
import { mulberry32 } from '../core/rng';
import { type RoundState, applyAction, initRound, startRound } from '../core/round';
import { DAIFUGO, DAIFUGO_ALL, EASY, type RuleConfig } from '../core/rules';
import { cards } from '../core/testkit';
import { type Difficulty, chooseAction, chooseReturn, determinize } from './ai';

function playOut(config: RuleConfig, levels: Difficulty[], seed: number): number[] {
  const rand = mulberry32(seed);
  const n = levels.length;
  let s: RoundState = startRound({ config, n, roundNo: 1, deck: shuffle(newDeck(), rand), firstSeat: Math.floor(rand() * n), prevPlaces: null });
  const played: number[] = [];
  for (let guard = 0; s.phase !== 'done' && guard < 1000; guard++) {
    const seat = s.phase === 'exchange' ? s.exchanges.find((e) => e.returned === null)!.rich : s.turn;
    const a = chooseAction({ state: s, seat, difficulty: levels[seat], played, seed: Math.floor(rand() * 1e9) });
    if (a.type === 'play') played.push(...a.play.cards);
    s = applyAction(s, a).state;
  }
  expect(s.phase).toBe('done');
  return s.places as number[];
}

describe('AI 계약', () => {
  it('세 난이도 모두 판을 끝까지 규칙대로 둠(어긋나면 applyAction 이 예외)', () => {
    for (const cfg of [EASY, DAIFUGO, DAIFUGO_ALL]) {
      for (let g = 0; g < 4; g++) playOut(cfg, ['easy', 'normal', 'hard', 'normal'], 100 + g);
    }
  });

  it('교환에서 돌려줄 카드는 장수가 맞고 낱장의 약한 카드부터', () => {
    expect(chooseReturn(cards('C3 D3 H4 S9 X'), 2)).toEqual(cards('H4 S9'));
    expect(chooseReturn(cards('C3 D3 X'), 2)).toEqual(cards('C3 D3'));
  });

  it('남의 손패를 채울 때 장수는 그대로, 내 손패와 나온 카드는 쓰지 않음', () => {
    const s = initRound(EASY, ['C3 C4 C5', 'D3 D4', 'H3 H4 H5'].map(cards), 1, null);
    const played = cards('S2');
    const d = determinize(s, 0, played, mulberry32(1));
    expect(d.hands.map((h) => h.length)).toEqual([3, 2, 3]);
    expect(d.hands[0]).toEqual(s.hands[0]);
    const others = [...d.hands[1], ...d.hands[2]];
    expect(others.some((c) => s.hands[0].includes(c) || played.includes(c))).toBe(false);
    expect(new Set(others).size).toBe(others.length);
  });

  it('빈 바닥이면 패스하지 않음', () => {
    const s = initRound(DAIFUGO, ['D3 C5 C6', 'H4 H8', 'S4 S9'].map(cards), 1, null);
    for (const d of ['easy', 'normal', 'hard'] as const) {
      expect(chooseAction({ state: s, seat: 0, difficulty: d, played: [], seed: 1 }).type).toBe('play');
    }
  });

  it('다 털 수 있으면 털어 냄(반칙 마무리가 아니면)', () => {
    const s = initRound(DAIFUGO, ['D3 C9', 'H4 H5 H6', 'S4 S5 S7'].map(cards), 1, null);
    const t = applyAction(s, { type: 'play', seat: 0, play: { kind: 'single', cards: [1], rank: 0, size: 1, suits: 2 } }).state;
    // 1번이 H4 를 내고, 차례가 다시 와서 0번은 C9 하나로 끝낼 수 있음
    const u = applyAction(t, { type: 'pass', seat: 1 }).state;
    const v = applyAction(u, { type: 'pass', seat: 2 }).state;
    expect(v.turn).toBe(0);
    const a = chooseAction({ state: v, seat: 0, difficulty: 'normal', played: [1], seed: 1 });
    expect(a).toMatchObject({ type: 'play', play: { cards: cards('C9') } });
  });
});

describe('어려움의 시간 예산 (온라인 봇은 Edge Function CPU 한도 안에서 둠)', () => {
  const start = () => startRound({ config: DAIFUGO_ALL, n: 6, roundNo: 1, deck: shuffle(newDeck(), mulberry32(9)), firstSeat: 0, prevPlaces: null });

  it('예산을 넘기면 그때까지 굴린 결과로 고르고 규칙에 맞음', () => {
    const s = start();
    let calls = 0;
    // 부를 때마다 1초씩 흐르는 시계
    const now = () => 1000 * calls++;
    const a = chooseAction({ state: s, seat: s.turn, difficulty: 'hard', played: [], seed: 3, budgetMs: 500, now });
    // 시작 시각 한 번, 첫 굴리기 묶음 뒤 한 번 보고 멈춤
    expect(calls).toBe(2);
    expect(() => applyAction(s, a)).not.toThrow();
  });

  it('예산이 넉넉하면 예산 없을 때와 같은 수', () => {
    const s = start();
    const base = { state: s, seat: s.turn, difficulty: 'hard' as const, played: [], seed: 5 };
    expect(chooseAction({ ...base, budgetMs: 1e9 })).toEqual(chooseAction(base));
  });
});

describe('난이도 순서', () => {
  it('보통은 쉬움보다 평균 순위가 좋음', () => {
    let normal = 0;
    let easy = 0;
    const games = 60;
    for (let g = 0; g < games; g++) {
      // 자리 편차를 없애려고 번갈아 앉힘
      const levels: Difficulty[] = g % 2 ? ['normal', 'easy', 'normal', 'easy'] : ['easy', 'normal', 'easy', 'normal'];
      const places = playOut(DAIFUGO, levels, 1000 + g);
      places.forEach((p, i) => (levels[i] === 'normal' ? (normal += p) : (easy += p)));
    }
    expect(normal / (games * 2)).toBeLessThan(easy / (games * 2));
  });
});
