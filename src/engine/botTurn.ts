// 온라인 봇 한 수: 서버(df_bot_view)가 준 봇 손패와 공개 정보로 혼자 하기와 같은 AI 를 돌림.
// Edge Function df-ai 와 PGlite 대조 시험(scripts/sql-parity.ts)이 같은 함수를 씀
import { DECK_SIZE } from '../core/cards';
import { type PlayKind, resolvePlay } from '../core/play';
import { type Action, type RoundState, RuleError } from '../core/round';
import { type RoomRow, configFromRoom, floorPlay } from '../store/mpModel';
import { type Difficulty, chooseAction } from './ai';

/** 남의 손패 자리를 채우는 값(카드를 모름) */
const UNKNOWN = -1;

/** 어려움 굴리기 시간 예산(ms). Edge Function 은 요청당 CPU 2초라 첫 실행(데우기 전)도 넉넉히 들어오게 둠 */
export const HARD_BUDGET_MS = 600;

type RoomFields = Pick<
  RoomRow,
  | 'rule_mode'
  | 'opt_suit_lock'
  | 'opt_jback'
  | 'opt_spade3'
  | 'opt_fall'
  | 'opt_foul'
  | 'round_no'
  | 'n_seats'
  | 'turn'
  | 'floor_cards'
  | 'floor_kind'
  | 'floor_rank'
  | 'floor_suits'
  | 'floor_owner'
  | 'passed'
  | 'places'
  | 'revolution'
  | 'jback'
  | 'lock_suits'
  | 'prev_places'
  | 'hand_counts'
>;

/** df_bot_view 가 돌려주는 jsonb. 봇이 할 일이 있을 때만 옴 */
export interface BotView extends RoomFields {
  version: number;
  status: 'playing' | 'exchange';
  seat: number;
  level: Difficulty;
  /** 봇 손패(받은 순서) */
  hand: number[];
  /** 어느 손패에도 없는 카드(오름차순). 어려움의 손패 추정용 */
  gone: number[];
  /** 교환이면 돌려줄 장수 */
  exchange_count: number | null;
  top_next: number;
  bottom_next: number;
}

export type BotMove =
  | { type: 'play'; cards: number[]; kind: PlayKind; low: number | null }
  | { type: 'pass' }
  | { type: 'exchange'; cards: number[] };

/** view 를 규칙 엔진의 판으로. 남의 손패는 장수만큼 UNKNOWN 으로 채움 */
export function stateFromBotView(v: BotView): RoundState {
  const exchange = v.status === 'exchange';
  return {
    config: configFromRoom(v),
    n: v.n_seats,
    roundNo: v.round_no,
    hands: v.hand_counts.map((k, i) => (i === v.seat ? v.hand.slice() : Array<number>(k).fill(UNKNOWN))),
    phase: exchange ? 'exchange' : 'play',
    turn: v.turn ?? -1,
    floor: floorPlay(v),
    floorOwner: v.floor_owner ?? -1,
    passed: v.passed.slice(),
    places: v.places.map((p) => (p === 0 ? null : p)),
    topNext: v.top_next,
    bottomNext: v.bottom_next,
    revolution: v.revolution,
    jBack: v.jback,
    lock: v.lock_suits,
    prevPlaces: v.prev_places ? v.prev_places.slice() : null,
    exchanges: exchange ? [{ rich: v.seat, poor: UNKNOWN, count: v.exchange_count ?? 0, given: [], returned: null }] : [],
  };
}

/** 봇의 수. 계단은 고른 가장 낮은 칸을 low 로 실어 서버가 같은 패로 읽게 함. now 는 시험용 시계 */
export function botMove(v: BotView, seed: number, now?: () => number): BotMove {
  const a = chooseAction({
    state: stateFromBotView(v),
    seat: v.seat,
    difficulty: v.level,
    played: v.gone,
    seed,
    budgetMs: HARD_BUDGET_MS,
    now,
  });
  if (a.type === 'pass') return { type: 'pass' };
  if (a.type === 'exchange') return { type: 'exchange', cards: a.cards.slice() };
  return { type: 'play', cards: a.play.cards.slice(), kind: a.play.kind, low: a.play.kind === 'stair' ? a.play.rank : null };
}

/** 시험과 대조용: 판 s 에서 서버가 봇 seat 에 돌려줄 view */
export function botViewFromRound(s: RoundState, seat: number, level: Difficulty, version: number): BotView {
  const ex = s.phase === 'exchange' ? s.exchanges.find((e) => e.rich === seat && e.returned === null) : undefined;
  const inHands = new Set(s.hands.flat());
  return {
    version,
    status: s.phase === 'exchange' ? 'exchange' : 'playing',
    seat,
    level,
    hand: s.hands[seat].slice(),
    gone: Array.from({ length: DECK_SIZE }, (_, c) => c).filter((c) => !inHands.has(c)),
    exchange_count: ex ? ex.count : null,
    rule_mode: s.config.mode,
    opt_suit_lock: s.config.suitLock,
    opt_jback: s.config.jBack,
    opt_spade3: s.config.spade3,
    opt_fall: s.config.fall,
    opt_foul: s.config.foulFinish,
    round_no: s.roundNo,
    n_seats: s.n,
    turn: s.turn < 0 ? null : s.turn,
    floor_cards: s.floor ? s.floor.cards.slice() : null,
    floor_kind: s.floor ? s.floor.kind : null,
    floor_rank: s.floor ? s.floor.rank : null,
    floor_suits: s.floor ? s.floor.suits : null,
    floor_owner: s.floorOwner < 0 ? null : s.floorOwner,
    passed: s.passed.slice(),
    places: s.places.map((p) => p ?? 0),
    top_next: s.topNext,
    bottom_next: s.bottomNext,
    revolution: s.revolution,
    jback: s.jBack,
    lock_suits: s.lock,
    prev_places: s.prevPlaces ? s.prevPlaces.slice() : null,
    hand_counts: s.hands.map((h) => h.length),
  };
}

/** 시험과 대조용: 봇의 수를 판 s 의 행동으로(서버와 같은 resolvePlay 판정) */
export function moveToAction(m: BotMove, seat: number, s: RoundState): Action {
  if (m.type === 'pass') return { type: 'pass', seat };
  if (m.type === 'exchange') return { type: 'exchange', seat, cards: m.cards };
  const play = resolvePlay(m.cards, m.kind, m.low, s, s.config);
  if (!play) throw new RuleError('illegal_play');
  return { type: 'play', seat, play };
}
