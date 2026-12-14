// 한 판의 진행(RULES.md 4.3, 5, 6, 7, 9절). 상태를 바꾸지 않고 새 상태를 돌려줌
// 서버 plpgsql(supabase/schema.sql 의 df__ 함수)이 같은 순서로 옮겨 씀. 고치면 npm run test:sql 로 대조함
import { DIAMOND_3, JOKER_RANK, RANK_2, RANK_3, RANK_8, RANK_J, dealHands, isJoker, rankOf } from './cards';
import {
  type Field,
  type Play,
  canBeat,
  hasRealRank,
  interpretPlays,
  isReversed,
  isSpade3Counter,
  lockAfter,
  samePlay,
} from './play';
import { MAX_PLAYERS, MIN_PLAYERS, type RuleConfig } from './rules';

export type Phase = 'exchange' | 'play' | 'done';

export interface ExchangePair {
  rich: number;
  poor: number;
  count: number;
}

export interface ExchangeState extends ExchangePair {
  /** 가난한 쪽이 자동으로 넘긴 카드(센 순서) */
  given: number[];
  /** 부자가 돌려준 카드(오름차순), 아직이면 null */
  returned: number[] | null;
}

export interface RoundState extends Field {
  config: RuleConfig;
  n: number;
  roundNo: number;
  hands: number[][];
  phase: Phase;
  /** 차례 자리. play 단계가 아니면 -1 */
  turn: number;
  /** 바닥 패를 낸 자리. 바닥이 비면 -1 */
  floorOwner: number;
  passed: boolean[];
  /** 이번 판 순위(1부터). 아직이면 null */
  places: (number | null)[];
  /** 다음에 위에서 줄 순위 */
  topNext: number;
  /** 다음에 아래에서 줄 순위(반칙 마무리, 대부호 몰락) */
  bottomNext: number;
  /** 지난 판 순위(자리별). 첫 판이면 null */
  prevPlaces: number[] | null;
  exchanges: ExchangeState[];
}

export type GameEvent =
  | { type: 'play'; seat: number; play: Play }
  | { type: 'pass'; seat: number }
  | { type: 'clear'; leader: number; reason: 'pass' | 'eight' | 'spade3' }
  | { type: 'revolution'; on: boolean }
  | { type: 'jBack' }
  | { type: 'lock'; suits: number }
  | { type: 'out'; seat: number; place: number; foul: boolean }
  | { type: 'fall'; seat: number; place: number }
  | { type: 'roundEnd'; places: number[] };

export interface StepResult {
  state: RoundState;
  events: GameEvent[];
}

export type Action =
  | { type: 'play'; seat: number; play: Play }
  | { type: 'pass'; seat: number }
  | { type: 'exchange'; seat: number; cards: number[] };

export type RuleErrorCode =
  | 'bad_phase'
  | 'not_your_turn'
  | 'not_in_hand'
  | 'illegal_play'
  | 'cannot_pass'
  | 'bad_exchange'
  | 'bad_players';

export class RuleError extends Error {
  constructor(readonly code: RuleErrorCode) {
    super(code);
    this.name = 'RuleError';
  }
}

function clone(s: RoundState): RoundState {
  return {
    ...s,
    hands: s.hands.map((h) => h.slice()),
    passed: s.passed.slice(),
    places: s.places.slice(),
    prevPlaces: s.prevPlaces ? s.prevPlaces.slice() : null,
    exchanges: s.exchanges.map((e) => ({ ...e, given: e.given.slice(), returned: e.returned ? e.returned.slice() : null })),
  };
}

/** 손패에서 카드를 빼고 남은 순서는 그대로 둠 */
function removeCards(hand: readonly number[], cards: readonly number[]): number[] {
  return hand.filter((c) => !cards.includes(c));
}

/** 교환에서 세기: 조커가 가장 셈. 혁명은 판이 끝나면 풀리므로 보통 세기 */
function exchangeStrength(card: number): number {
  return isJoker(card) ? JOKER_RANK : rankOf(card);
}

/** 가장 센 카드 count 장(센 순서). 세기가 같으면 손패 앞쪽(나눈 순서가 무작위) */
export function strongestCards(hand: readonly number[], count: number): number[] {
  const rest = hand.slice();
  const out: number[] = [];
  for (let k = 0; k < count && rest.length; k++) {
    let best = 0;
    for (let i = 1; i < rest.length; i++) if (exchangeStrength(rest[i]) > exchangeStrength(rest[best])) best = i;
    out.push(rest.splice(best, 1)[0]);
  }
  return out;
}

/** 가장 약한 카드 count 장(오름차순). 세기가 같으면 손패 앞쪽 */
export function weakestCards(hand: readonly number[], count: number): number[] {
  const rest = hand.slice();
  const out: number[] = [];
  for (let k = 0; k < count && rest.length; k++) {
    let best = 0;
    for (let i = 1; i < rest.length; i++) if (exchangeStrength(rest[i]) < exchangeStrength(rest[best])) best = i;
    out.push(rest.splice(best, 1)[0]);
  }
  return out.sort((a, b) => a - b);
}

/** 교환 짝(6절). places 는 지난 판 순위(자리별). 4명 이상은 1등과 꼴찌 2장, 2등과 끝에서 둘째 1장. 3명은 1등과 3등 1장 */
export function exchangePairs(places: readonly number[]): ExchangePair[] {
  const n = places.length;
  const seatOf = (p: number) => places.indexOf(p);
  if (n === 3) return [{ rich: seatOf(1), poor: seatOf(3), count: 1 }];
  return [
    { rich: seatOf(1), poor: seatOf(n), count: 2 },
    { rich: seatOf(2), poor: seatOf(n - 1), count: 1 },
  ];
}

function remaining(s: RoundState): number[] {
  const out: number[] = [];
  for (let i = 0; i < s.n; i++) if (s.places[i] === null) out.push(i);
  return out;
}

/** from 다음 자리부터 남은 사람 중 패스하지 않은 첫 자리 */
function nextEligible(s: RoundState, from: number): number {
  for (let k = 1; k <= s.n; k++) {
    const i = (from + k) % s.n;
    if (s.places[i] === null && !s.passed[i]) return i;
  }
  return -1;
}

/** 바닥 정리 뒤 시작할 자리: 그 자리가 남았으면 그 자리, 나갔으면 다음 남은 자리 */
function leaderFrom(s: RoundState, seat: number): number {
  for (let k = 0; k < s.n; k++) {
    const i = (seat + k) % s.n;
    if (s.places[i] === null) return i;
  }
  return -1;
}

/** 바닥 패를 낸 사람을 뺀 남은 사람 모두가 패스했는지 */
function allOthersPassed(s: RoundState): boolean {
  for (let i = 0; i < s.n; i++) if (i !== s.floorOwner && s.places[i] === null && !s.passed[i]) return false;
  return true;
}

function clearFloor(s: RoundState, leader: number, reason: 'pass' | 'eight' | 'spade3', events: GameEvent[]): void {
  s.floor = null;
  s.floorOwner = -1;
  s.lock = null;
  s.jBack = false;
  s.passed.fill(false);
  s.turn = leader;
  events.push({ type: 'clear', leader, reason });
}

/** 남은 사람이 1명 이하면 판을 끝냄 */
function maybeEndRound(s: RoundState, events: GameEvent[]): boolean {
  const left = remaining(s);
  if (left.length > 1) return false;
  for (const i of left) s.places[i] = s.topNext++;
  s.phase = 'done';
  s.turn = -1;
  s.floor = null;
  s.floorOwner = -1;
  s.lock = null;
  s.jBack = false;
  events.push({ type: 'roundEnd', places: s.places as number[] });
  return true;
}

/** 교환이 끝나 play 단계로 감. 첫 판은 ♦3, 둘째 판부터는 대빈민(지난 판 꼴찌)이 시작 */
function beginPlay(s: RoundState): void {
  s.phase = 'play';
  if (s.prevPlaces) {
    s.turn = s.prevPlaces.indexOf(s.n);
  } else {
    const holder = s.hands.findIndex((h) => h.includes(DIAMOND_3));
    s.turn = holder >= 0 ? holder : 0;
  }
}

/**
 * 손패를 받은 판을 만듦. prevPlaces(지난 판 순위, 자리별)가 있으면 가장 센 카드를 자동으로 넘기고 교환 단계로 감
 */
export function initRound(
  config: RuleConfig,
  hands: number[][],
  roundNo: number,
  prevPlaces: number[] | null,
): RoundState {
  const n = hands.length;
  if (n < MIN_PLAYERS || n > MAX_PLAYERS) throw new RuleError('bad_players');
  if (prevPlaces) {
    const sorted = prevPlaces.slice().sort((a, b) => a - b);
    if (sorted.length !== n || sorted.some((p, i) => p !== i + 1)) throw new RuleError('bad_players');
  }
  const s: RoundState = {
    config,
    n,
    roundNo,
    hands: hands.map((h) => h.slice()),
    phase: 'play',
    turn: -1,
    floor: null,
    floorOwner: -1,
    passed: Array(n).fill(false),
    places: Array(n).fill(null),
    topNext: 1,
    bottomNext: n,
    revolution: false,
    jBack: false,
    lock: null,
    prevPlaces: prevPlaces ? prevPlaces.slice() : null,
    exchanges: [],
  };
  if (prevPlaces) {
    for (const pair of exchangePairs(prevPlaces)) {
      const given = strongestCards(s.hands[pair.poor], pair.count);
      s.hands[pair.poor] = removeCards(s.hands[pair.poor], given);
      s.hands[pair.rich] = [...s.hands[pair.rich], ...given];
      s.exchanges.push({ ...pair, given, returned: null });
    }
    s.phase = 'exchange';
    return s;
  }
  beginPlay(s);
  return s;
}

/** 덱을 나눠 판을 시작함. deck(섞인 순서)과 firstSeat(1장 더 받는 첫 자리)는 무작위로 정해 넣음 */
export function startRound(opts: {
  config: RuleConfig;
  n: number;
  roundNo: number;
  deck: readonly number[];
  firstSeat: number;
  prevPlaces: number[] | null;
}): RoundState {
  return initRound(opts.config, dealHands(opts.deck, opts.n, opts.firstSeat), opts.roundNo, opts.prevPlaces);
}

/** 부자가 돌려줄 카드를 냄(6절). 모두 돌려주면 play 단계로 감 */
export function applyExchange(state: RoundState, seat: number, cards: readonly number[]): RoundState {
  if (state.phase !== 'exchange') throw new RuleError('bad_phase');
  const idx = state.exchanges.findIndex((e) => e.rich === seat && e.returned === null);
  if (idx < 0) throw new RuleError('bad_exchange');
  const ex = state.exchanges[idx];
  const hand = state.hands[seat];
  if (cards.length !== ex.count || new Set(cards).size !== cards.length || cards.some((c) => !hand.includes(c))) {
    throw new RuleError('bad_exchange');
  }
  const s = clone(state);
  const back = cards.slice().sort((a, b) => a - b);
  s.hands[seat] = removeCards(s.hands[seat], back);
  s.hands[ex.poor] = [...s.hands[ex.poor], ...back];
  s.exchanges[idx].returned = back;
  if (s.exchanges.every((e) => e.returned !== null)) beginPlay(s);
  return s;
}

/** 반칙 마무리인지: 조커, 가장 센 숫자(보통 2, 혁명 중 3), 실제 8(8 자르기를 켠 경우). revolution 은 내기 전 상태 */
function isFoulFinish(play: Play, revolution: boolean, config: RuleConfig): boolean {
  if (!config.foulFinish) return false;
  if (play.cards.some(isJoker)) return true;
  if (hasRealRank(play, revolution ? RANK_3 : RANK_2)) return true;
  return config.eightCut && hasRealRank(play, RANK_8);
}

/** 패를 냄 */
export function applyPlay(state: RoundState, seat: number, play: Play): StepResult {
  if (state.phase !== 'play') throw new RuleError('bad_phase');
  if (state.turn !== seat) throw new RuleError('not_your_turn');
  const hand = state.hands[seat];
  if (play.cards.length === 0 || play.cards.some((c) => !hand.includes(c))) throw new RuleError('not_in_hand');
  // 넘겨받은 객체의 size, suits 를 믿지 않고 엔진이 다시 만든 패를 씀
  const checked = interpretPlays(play.cards, play.kind, state.config).find((p) => samePlay(p, play));
  if (!checked || !canBeat(checked, state, state.config)) throw new RuleError('illegal_play');
  play = checked;

  const s = clone(state);
  const events: GameEvent[] = [{ type: 'play', seat, play }];
  const cfg = s.config;
  const revBefore = s.revolution;
  const spade3 = isSpade3Counter(play, state, cfg);
  const eight = cfg.eightCut && hasRealRank(play, RANK_8);
  // 바로 정리되는 패는 무늬 묶기, J 백을 걸지 않음(혁명은 판 끝까지 가므로 그대로 적용)
  const clearsNow = spade3 || eight;

  s.hands[seat] = removeCards(s.hands[seat], play.cards);
  if (!clearsNow) {
    const lock = lockAfter(state, play, cfg);
    if (lock !== null && state.lock === null) events.push({ type: 'lock', suits: lock });
    s.lock = lock;
  }
  if (cfg.revolution && play.kind === 'group' && play.size >= 4) {
    s.revolution = !s.revolution;
    events.push({ type: 'revolution', on: s.revolution });
  }
  if (!clearsNow && cfg.jBack && !s.jBack && hasRealRank(play, RANK_J)) {
    s.jBack = true;
    events.push({ type: 'jBack' });
  }
  s.floor = play;
  s.floorOwner = seat;
  if (!cfg.passLock) s.passed.fill(false);

  if (s.hands[seat].length === 0) {
    const foul = isFoulFinish(play, revBefore, cfg);
    const place = foul ? s.bottomNext-- : s.topNext++;
    s.places[seat] = place;
    events.push({ type: 'out', seat, place, foul });
    if (place === 1 && cfg.fall && s.prevPlaces) {
      const top = s.prevPlaces.indexOf(1);
      if (top >= 0 && top !== seat && s.places[top] === null) {
        const fallPlace = s.bottomNext--;
        s.places[top] = fallPlace;
        s.hands[top] = [];
        events.push({ type: 'fall', seat: top, place: fallPlace });
      }
    }
    if (maybeEndRound(s, events)) return { state: s, events };
  }

  if (clearsNow) {
    clearFloor(s, leaderFrom(s, seat), spade3 ? 'spade3' : 'eight', events);
  } else if (allOthersPassed(s)) {
    clearFloor(s, leaderFrom(s, seat), 'pass', events);
  } else {
    s.turn = nextEligible(s, seat);
  }
  return { state: s, events };
}

/** 패스함. 바닥이 빈 상태에서 시작하는 사람은 패스할 수 없음 */
export function applyPass(state: RoundState, seat: number): StepResult {
  if (state.phase !== 'play') throw new RuleError('bad_phase');
  if (state.turn !== seat) throw new RuleError('not_your_turn');
  if (!state.floor) throw new RuleError('cannot_pass');
  const s = clone(state);
  const events: GameEvent[] = [{ type: 'pass', seat }];
  s.passed[seat] = true;
  if (allOthersPassed(s)) {
    clearFloor(s, leaderFrom(s, s.floorOwner), 'pass', events);
  } else {
    s.turn = nextEligible(s, seat);
  }
  return { state: s, events };
}

/** 가장 약한 낱장(지금 세기, 조커는 손패가 조커뿐일 때만). 세기가 같으면 손패 앞쪽 */
export function weakestSingle(hand: readonly number[], field: Field): number {
  const rev = isReversed(field);
  const key = (c: number) => (isJoker(c) ? 100 : rev ? 12 - rankOf(c) : rankOf(c));
  let best = hand[0];
  for (const c of hand) if (key(c) < key(best)) best = c;
  return best;
}

/** 시간 초과 때 할 행동(9절, 6절). 교환 단계면 아직 안 돌려준 부자마다 가장 약한 카드 */
export function autoActions(state: RoundState): Action[] {
  if (state.phase === 'exchange') {
    return state.exchanges
      .filter((e) => e.returned === null)
      .map((e) => ({ type: 'exchange' as const, seat: e.rich, cards: weakestCards(state.hands[e.rich], e.count) }));
  }
  if (state.phase !== 'play') return [];
  const seat = state.turn;
  if (state.floor) return [{ type: 'pass', seat }];
  const c = weakestSingle(state.hands[seat], state);
  return [{ type: 'play', seat, play: interpretPlays([c], 'single', state.config)[0] }];
}

/** 행동 하나를 적용함 */
export function applyAction(state: RoundState, action: Action): StepResult {
  switch (action.type) {
    case 'play':
      return applyPlay(state, action.seat, action.play);
    case 'pass':
      return applyPass(state, action.seat);
    case 'exchange':
      return { state: applyExchange(state, action.seat, action.cards), events: [] };
  }
}

/** 남은 자리 목록 */
export function remainingSeats(state: RoundState): number[] {
  return remaining(state);
}
