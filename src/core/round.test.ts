// RULES.md 4.3(패스와 바닥 정리), 5절(차례), 6절(계급과 교환), 7절(추가 룰), 9절(시간 초과 자동 처리)
import { describe, expect, it } from 'vitest';
import { DIAMOND_3, newDeck } from './cards';
import { type Play, interpretPlays } from './play';
import { DAIFUGO, DAIFUGO_ALL, EASY, type RuleConfig, makeConfig } from './rules';
import {
  type RoundState,
  RuleError,
  applyExchange,
  applyPass,
  applyPlay,
  autoActions,
  exchangePairs,
  initRound,
  startRound,
} from './round';
import { cards } from './testkit';

/** 시험용 판: 손패를 직접 줌. turn 을 주면 그 자리부터 시작 */
function round(config: RuleConfig, hands: string[], extra: Partial<RoundState> = {}): RoundState {
  const s = initRound(config, hands.map(cards), 1, null);
  return { ...s, ...extra };
}

function P(text: string, kind: Play['kind'] = 'single', config: RuleConfig = DAIFUGO_ALL, low?: number): Play {
  const ps = interpretPlays(cards(text), kind, config);
  return low === undefined ? ps[0] : ps.find((p) => p.rank === low)!;
}

/** 순서대로 행동함. 'p:H5' 는 낱장, 'p:H5 S5/g' 는 묶음, 'p:H5 H6 H7/s' 는 계단, '-' 는 패스 */
function run(s: RoundState, steps: string[]): RoundState {
  for (const step of steps) {
    if (step === '-') {
      s = applyPass(s, s.turn).state;
      continue;
    }
    const [body, k] = step.slice(2).split('/');
    const kind = k === 'g' ? 'group' : k === 's' ? 'stair' : 'single';
    s = applyPlay(s, s.turn, P(body, kind, s.config)).state;
  }
  return s;
}

describe('5절 차례', () => {
  it('첫 판은 ♦3 을 가진 사람이 시작, ♦3 을 꼭 넣을 필요는 없음', () => {
    const s = round(EASY, ['C4 H9', 'D3 S9', 'H4 C9']);
    expect(s.phase).toBe('play');
    expect(s.turn).toBe(1);
    const t = applyPlay(s, 1, P('S9')).state;
    expect(t.turn).toBe(2);
  });

  it('startRound 는 덱을 나누고 ♦3 가진 자리부터', () => {
    const s = startRound({ config: EASY, n: 4, roundNo: 1, deck: newDeck(), firstSeat: 0, prevPlaces: null });
    expect(s.hands.map((h) => h.length)).toEqual([14, 14, 13, 13]);
    expect(s.hands[s.turn]).toContain(DIAMOND_3);
  });

  it('자리 순서대로 돌고, 차례가 아니면 거절', () => {
    const s = round(EASY, ['D3 C5 C6', 'H4 H8 H9', 'S4 S8 S9']);
    expect(() => applyPlay(s, 1, P('H4'))).toThrow(RuleError);
    const t = applyPlay(s, 0, P('C5')).state;
    expect(t.turn).toBe(1);
  });

  it('손패에 없는 카드나 이기지 못하는 패는 거절', () => {
    const s = round(EASY, ['D3 C5 C6', 'H4 H8 H9', 'S4 S8 S9']);
    expect(() => applyPlay(s, 0, P('H9'))).toThrow(/not_in_hand/);
    const t = applyPlay(s, 0, P('C6')).state;
    expect(() => applyPlay(t, 1, P('H4'))).toThrow(/illegal_play/);
  });

  it('size, suits 를 꾸민 패는 거절', () => {
    let s = round(EASY, ['D3 C5 D5 H5', 'H7 S7 HK', 'S4 S8 S9']);
    s = applyPlay(s, 0, P('C5 D5 H5', 'group', EASY)).state;
    const fake = { ...P('H7 S7', 'group', EASY), size: 3 };
    expect(() => applyPlay(s, 1, fake)).toThrow(/illegal_play/);
  });

  it('지난 판 순위가 1~n 이 아니면 거절', () => {
    expect(() => initRound(EASY, ['C3', 'C4', 'C5'].map(cards), 2, [1, 2, 4])).toThrow(/bad_players/);
    expect(() => initRound(EASY, ['C3', 'C4', 'C5'].map(cards), 2, [1, 2])).toThrow(/bad_players/);
  });

  it('다 낸 사람은 빠지고 다음 순위, 한 명이 남으면 판이 끝나고 꼴찌', () => {
    let s = round(EASY, ['D3', 'H4 H8', 'S5 S9']);
    s = run(s, ['p:D3']);
    expect(s.places[0]).toBe(1);
    expect(s.turn).toBe(1);
    s = run(s, ['p:H4', 'p:S5', 'p:H8']);
    // 1번이 H8 로 나감 → 남은 2번이 꼴찌
    expect(s.places).toEqual([1, 2, 3]);
    expect(s.phase).toBe('done');
  });
});

describe('4.3 패스와 바닥 정리', () => {
  it('빈 바닥에서 시작하는 사람은 패스할 수 없음', () => {
    const s = round(EASY, ['D3 C5', 'H4 H8', 'S4 S8']);
    expect(() => applyPass(s, 0)).toThrow(/cannot_pass/);
  });

  it('쉬운 규칙: 패스한 사람도 다음 차례에 다시 냄', () => {
    let s = round(EASY, ['D3 C5 CA', 'H4 H8 HK', 'S4 S9 S10']);
    s = run(s, ['p:D3', '-', 'p:S4']);
    expect(s.turn).toBe(0);
    expect(s.passed).toEqual([false, false, false]);
    s = run(s, ['p:C5']);
    expect(s.turn).toBe(1);
    s = run(s, ['p:H8']);
    expect(s.floor?.rank).toBe(5);
  });

  it('쉬운 규칙: 마지막으로 낸 사람 다음부터 남은 사람 모두가 이어서 패스하면 정리, 낸 사람이 시작', () => {
    let s = round(EASY, ['D3 C5 CA', 'H4 H8 HK', 'S4 S9 S10']);
    s = run(s, ['p:CA', '-', '-']);
    expect(s.floor).toBe(null);
    expect(s.turn).toBe(0);
  });

  it('대부호 규칙: 한 번 패스하면 바닥 정리까지 건너뜀', () => {
    let s = round(DAIFUGO, ['D3 C5 CA C7', 'H4 H8 HK H7', 'S4 S9 S10 S7']);
    s = run(s, ['p:D3', '-', 'p:S4', 'p:C5']);
    // 1번은 패스로 잠겨 건너뛰고 2번 차례
    expect(s.turn).toBe(2);
    s = run(s, ['p:S9', '-']);
    // 0번 패스 → 1번은 잠김 → 2번만 남았으니 정리, 2번이 시작
    expect(s.floor).toBe(null);
    expect(s.turn).toBe(2);
    expect(s.passed).toEqual([false, false, false]);
  });

  it('바닥 정리 때 낸 사람이 이미 나갔으면 그 자리 다음의 남은 사람이 시작', () => {
    let s = round(EASY, ['D3 CA', 'H4 H8', 'S4 S9', 'C4 C9']);
    s = run(s, ['p:D3', 'p:H4', '-', '-', 'p:CA']);
    expect(s.places[0]).toBe(1);
    s = run(s, ['-', '-', '-']);
    expect(s.floor).toBe(null);
    expect(s.turn).toBe(1);
  });

  it('대부호 규칙: 낸 사람이 나간 뒤 남은 사람 모두 패스하면 정리', () => {
    let s = round(DAIFUGO, ['D3 CA', 'H4 H8', 'S4 S9', 'C4 C9']);
    s = run(s, ['p:D3', '-', 'p:S4', '-', 'p:CA']);
    // 1번, 3번은 이미 패스 → 2번만 패스하면 정리
    expect(s.turn).toBe(2);
    s = run(s, ['-']);
    expect(s.floor).toBe(null);
    expect(s.turn).toBe(1);
  });
});

describe('6절 계급과 교환', () => {
  it('교환 짝: 4명 이상은 1등과 꼴찌 2장, 2등과 끝에서 둘째 1장', () => {
    expect(exchangePairs([2, 4, 1, 3])).toEqual([
      { rich: 2, poor: 1, count: 2 },
      { rich: 0, poor: 3, count: 1 },
    ]);
    expect(exchangePairs([3, 1, 2])).toEqual([{ rich: 1, poor: 0, count: 1 }]);
    expect(exchangePairs([1, 2, 3, 4, 5, 6])).toEqual([
      { rich: 0, poor: 5, count: 2 },
      { rich: 1, poor: 4, count: 1 },
    ]);
  });

  it('둘째 판: 가장 센 카드가 자동으로 넘어가고(조커가 가장 셈), 받은 쪽이 고른 카드를 돌려줌', () => {
    const hands = ['C3 C4 C5', 'D4 D5 D6', 'H5 X S2 H2', 'S6 S7 S8'].map(cards);
    // 지난 판 순위: 0번 1등, 1번 2등, 2번 4등(대빈민), 3번 3등
    let s = initRound(DAIFUGO, hands, 2, [1, 2, 4, 3]);
    expect(s.phase).toBe('exchange');
    // 대빈민(2번)의 가장 센 2장: 조커, 그리고 2 중 손패 앞쪽 S2
    expect(s.hands[0]).toEqual(cards('C3 C4 C5 X S2'));
    expect(s.hands[2]).toEqual(cards('H5 H2'));
    // 빈민(3번) 가장 센 1장 S8 → 부호(1번)
    expect(s.hands[1]).toEqual(cards('D4 D5 D6 S8'));
    expect(() => applyExchange(s, 0, cards('C3'))).toThrow(/bad_exchange/);
    s = applyExchange(s, 0, cards('C3 C4'));
    expect(s.hands[2]).toEqual(cards('H5 H2 C3 C4'));
    expect(s.phase).toBe('exchange');
    s = applyExchange(s, 1, cards('S8'));
    expect(s.phase).toBe('play');
    // 대빈민이 시작
    expect(s.turn).toBe(2);
  });

  it('3명이면 부호와 빈민이 1장씩', () => {
    const hands = ['C3 C4', 'D4 DA', 'H5 HK'].map(cards);
    const s = initRound(EASY, hands, 2, [3, 2, 1]);
    expect(s.hands[2]).toEqual(cards('H5 HK C4'));
    expect(s.exchanges).toHaveLength(1);
  });

  it('돌려줄 카드를 시간 안에 안 고르면 가장 약한 카드', () => {
    const hands = ['C3 C4 C5', 'D4 D5 D6', 'H5 X S2 H2', 'S6 S7 S8'].map(cards);
    const s = initRound(DAIFUGO, hands, 2, [1, 2, 4, 3]);
    const acts = autoActions(s);
    expect(acts).toEqual([
      { type: 'exchange', seat: 0, cards: cards('C3 C4') },
      { type: 'exchange', seat: 1, cards: cards('D4') },
    ]);
  });
});

describe('7절 혁명', () => {
  it('같은 숫자 4장 이상이면 뒤집히고 바닥 정리 뒤에도 이어짐, 다시 4장이면 돌아옴', () => {
    let s = round(DAIFUGO, ['D3 C5 D5 H5 S5 C2', 'H4 H9 HK HA', 'S4 S9 S10 SA']);
    s = run(s, ['p:C5 D5 H5 S5/g']);
    expect(s.revolution).toBe(true);
    s = run(s, ['-', '-']);
    expect(s.floor).toBe(null);
    expect(s.revolution).toBe(true);
    s = run(s, ['p:C2', 'p:H9']);
    expect(s.floor?.rank).toBe(6);
  });

  it('조커를 낀 4장도 혁명, 계단으로는 안 일어남', () => {
    let s = round(DAIFUGO, ['D3 C5 D5 H5 X C2', 'H4 H8 HK HA', 'S4 S9 S10 SA']);
    s = run(s, ['p:C5 D5 H5 X/g']);
    expect(s.revolution).toBe(true);
    let t = round(DAIFUGO, ['D3 C5 C6 C7 C8', 'H4 H8 HK HA', 'S4 S9 S10 SA']);
    t = run(t, ['p:C5 C6 C7 C8/s']);
    expect(t.revolution).toBe(false);
  });

  it('쉬운 규칙에는 혁명이 없음', () => {
    let s = round(EASY, ['D3 C5 D5 H5 S5 C2', 'H4 H8 HK HA', 'S4 S9 S10 SA']);
    s = run(s, ['p:C5 D5 H5 S5/g']);
    expect(s.revolution).toBe(false);
  });
});

describe('7절 8 자르기', () => {
  it('실제 8 이 든 패를 내면 바로 정리하고 낸 사람이 다시 시작', () => {
    let s = round(DAIFUGO, ['D3 C8 C9', 'H4 H10 HK', 'S4 S5 S10']);
    s = run(s, ['p:D3', 'p:H4', 'p:S5', 'p:C8']);
    expect(s.floor).toBe(null);
    expect(s.turn).toBe(0);
  });

  it('계단에 8 이 들어도 됨, 조커로 8 을 대신하면 안 됨', () => {
    let s = round(DAIFUGO, ['D3 C7 C8 C9 C10', 'H4 HK', 'S4 S9']);
    s = run(s, ['p:C7 C8 C9/s']);
    expect(s.floor).toBe(null);
    let t = round(DAIFUGO, ['D3 C7 X C9 C10', 'H4 HK', 'S4 S9']);
    t = run(t, ['p:C7 X C9/s']);
    expect(t.floor?.kind).toBe('stair');
  });

  it('8 로 나가면 다음 남은 사람이 시작', () => {
    let s = round(DAIFUGO, ['D3 C8', 'H4 HK', 'S4 S9']);
    s = run(s, ['p:D3', '-', '-', 'p:C8']);
    expect(s.places[0]).toBe(1);
    expect(s.floor).toBe(null);
    expect(s.turn).toBe(1);
  });

  it('쉬운 규칙에는 없음', () => {
    let s = round(EASY, ['D3 C8 C9', 'H4 H10 HK', 'S4 S9 S10']);
    s = run(s, ['p:C8']);
    expect(s.floor?.rank).toBe(5);
  });
});

describe('바로 정리되는 패의 효과', () => {
  it('8 자르기 계단의 J 는 J 백을 걸지 않음', () => {
    const cfg = makeConfig('daifugo', { jBack: true });
    const s = round(cfg, ['D3 H8 H9 H10 HJ C4', 'H4 HK', 'S4 S9']);
    const r = applyPlay(s, 0, P('H8 H9 H10 HJ', 'stair', cfg));
    expect(r.state.jBack).toBe(false);
    expect(r.events.map((e) => e.type)).toEqual(['play', 'clear']);
  });
});

describe('7절 무늬 묶기', () => {
  it('같은 무늬가 이어지면 바닥 정리까지 그 무늬만', () => {
    const cfg = makeConfig('daifugo', { suitLock: true });
    let s = round(cfg, ['D3 H5 C9', 'H4 H6 SK', 'S4 HQ S10']);
    s = run(s, ['p:H5', 'p:H6']);
    expect(s.lock).toBe(0b0100);
    expect(() => applyPlay(s, 2, P('S10', 'single', cfg))).toThrow(/illegal_play/);
    s = run(s, ['p:HQ', '-', '-']);
    expect(s.floor).toBe(null);
    expect(s.lock).toBe(null);
  });
});

describe('7절 J 백', () => {
  it('실제 J 가 든 패를 내면 바닥 정리까지 뒤집힘', () => {
    const cfg = makeConfig('daifugo', { jBack: true });
    let s = round(cfg, ['D3 CJ C9', 'H4 H10 HK', 'S4 SQ S10']);
    s = run(s, ['p:CJ']);
    expect(s.jBack).toBe(true);
    expect(() => applyPlay(s, 1, P('HK', 'single', cfg))).toThrow(/illegal_play/);
    s = run(s, ['p:H10', '-', '-']);
    expect(s.floor).toBe(null);
    expect(s.jBack).toBe(false);
  });
});

describe('7절 스페이드 3 반격', () => {
  it('조커 낱장에 ♠3 낱장으로 이기고 바로 정리, 낸 사람이 시작', () => {
    const cfg = makeConfig('daifugo', { spade3: true });
    let s = round(cfg, ['D3 X C9', 'H4 H10 HK', 'S3 SQ S10']);
    s = run(s, ['p:X', '-', 'p:S3']);
    expect(s.floor).toBe(null);
    expect(s.turn).toBe(2);
  });
});

describe('7절 대부호 몰락', () => {
  const hands = () => ['C3 C4 C5 CK', 'D4 D5', 'H5 HK HA', 'S6 S7 S8'].map(cards);

  it('둘째 판부터 대부호가 아닌 사람이 1등으로 나가면 대부호는 꼴찌로 빠짐', () => {
    const cfg = makeConfig('daifugo', { fall: true });
    let s = initRound(cfg, hands(), 2, [1, 3, 2, 4]);
    // 교환은 바로 끝냄: 0번 대부호가 2장, 2번 부호가 1장 돌려줌
    s = applyExchange(s, 0, cards('C3 C4'));
    s = applyExchange(s, 2, [s.hands[2][0]]);
    expect(s.phase).toBe('play');
    // 1번이 가진 카드를 모두 내도록 손패를 직접 정함
    s = { ...s, hands: [cards('C5 CK HA'), cards('D9'), cards('H5 HK'), cards('S6 S7')], turn: 1 };
    s = applyPlay(s, 1, P('D9', 'single', cfg)).state;
    expect(s.places[1]).toBe(1);
    expect(s.places[0]).toBe(4);
    expect(s.hands[0]).toEqual([]);
  });

  it('첫 판이나 끈 방에서는 없음', () => {
    let s = initRound(DAIFUGO, hands(), 2, [1, 3, 2, 4]);
    s = applyExchange(s, 0, cards('C3 C4'));
    s = applyExchange(s, 2, [s.hands[2][0]]);
    s = { ...s, hands: [cards('C5 CK HA'), cards('D9'), cards('H5 HK'), cards('S6 S7')], turn: 1 };
    s = applyPlay(s, 1, P('D9', 'single', DAIFUGO)).state;
    expect(s.places[0]).toBe(null);
  });
});

describe('7절 반칙 마무리', () => {
  const cfg = makeConfig('daifugo', { foulFinish: true });

  it('마지막 패에 조커, 2, 실제 8 이 있으면 남은 순위 중 가장 아래', () => {
    let s = round(cfg, ['D3 S2', 'H4 H5 H6', 'S4 S9 S10', 'C4 C9 C10']);
    s = run(s, ['p:D3', '-', '-', '-', 'p:S2']);
    expect(s.places[0]).toBe(4);
  });

  it('여러 명이면 먼저 반칙한 사람이 더 아래', () => {
    let s = round(cfg, ['D3 X', 'C2', 'S4 S9 S10', 'C4 C9 C10']);
    s = run(s, ['p:D3', 'p:C2']);
    expect(s.places[1]).toBe(4);
    s = run(s, ['-', '-', 'p:X']);
    expect(s.places[0]).toBe(3);
  });

  it('혁명 중에는 2 대신 3 이 반칙', () => {
    let s = round(cfg, ['D3 S2', 'H4 H5 H6', 'S4 S9 S10', 'C4 C9 C10'], { revolution: true });
    s = run(s, ['p:D3', '-', '-', '-', 'p:S2']);
    expect(s.places[0]).toBe(1);
    let t = round(cfg, ['D3 C7 H3', 'H4 H5 H6', 'S4 S9 S10', 'C4 C9 C10'], { revolution: true });
    t = run(t, ['p:C7', '-', '-', '-', 'p:D3 H3/g']);
    expect(t.places[0]).toBe(4);
  });

  it('끈 방에서는 그대로 1등', () => {
    let s = round(DAIFUGO, ['D3 S2', 'H4 H5 H6', 'S4 S9 S10', 'C4 C9 C10']);
    s = run(s, ['p:D3', '-', '-', '-', 'p:S2']);
    expect(s.places[0]).toBe(1);
  });
});

describe('9절 시간 초과 자동 처리', () => {
  it('바닥이 있으면 패스', () => {
    let s = round(EASY, ['D3 C5', 'H4 H8', 'S4 S8']);
    s = run(s, ['p:C5']);
    expect(autoActions(s)).toEqual([{ type: 'pass', seat: 1 }]);
  });

  it('빈 바닥에서 시작할 차례면 가장 약한 낱장(조커는 마지막)', () => {
    const s = round(EASY, ['X D3 C5', 'H4 H8', 'S4 S8']);
    expect(autoActions(s)).toEqual([{ type: 'play', seat: 0, play: P('D3', 'single', EASY) }]);
    const t = round(EASY, ['X', 'H4 H8', 'D3 S8'], { turn: 0 });
    expect(autoActions(t)).toEqual([{ type: 'play', seat: 0, play: P('X', 'single', EASY) }]);
  });

  it('혁명 중이면 가장 약한 낱장은 숫자가 가장 높은 카드', () => {
    const s = round(DAIFUGO, ['D3 C5 S2', 'H4 H8', 'S4 S8'], { revolution: true });
    expect(autoActions(s)).toEqual([{ type: 'play', seat: 0, play: P('S2', 'single', DAIFUGO) }]);
  });
});
