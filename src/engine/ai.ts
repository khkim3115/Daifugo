// 혼자 하기 AI. 공개 정보(내 손패, 바닥, 장수, 이미 나온 카드)만 봄
// 쉬움: 휴리스틱 점수 상위 몇 개 중 무작위. 보통: 휴리스틱 최선. 어려움: 남의 손패를 무작위로 채워 보통 정책으로 끝까지 굴려 본 평균 순위
import { DECK_SIZE, RANK_2, RANK_8, isJoker, rankOf } from '../core/cards';
import { type Field, type Play, hasRealRank, isReversed, legalPlays } from '../core/play';
import { mulberry32 } from '../core/rng';
import { type Action, type RoundState, applyAction, weakestCards } from '../core/round';
import type { RuleConfig } from '../core/rules';

export type Difficulty = 'easy' | 'normal' | 'hard';

export const DIFFICULTY_LABELS: Record<Difficulty, string> = { easy: '쉬움', normal: '보통', hard: '어려움' };

/** 지금 세기로 본 카드 세기(0 약함 ~ 12 셈, 조커 14) */
function power(card: number, reversed: boolean): number {
  if (isJoker(card)) return 14;
  const r = rankOf(card);
  return reversed ? 12 - r : r;
}

/**
 * 손패 점수(클수록 좋음). 숫자 종류 수(내야 할 횟수)가 적고, 약한 숫자가 적고, 바닥을 끊을 센 카드가 많을수록 좋음
 */
export function handScore(hand: readonly number[], reversed: boolean, config: RuleConfig): number {
  if (hand.length === 0) return 100;
  const ranks = new Set<number>();
  let weak = 0;
  let winners = 0;
  for (const c of hand) {
    if (isJoker(c)) {
      // 조커는 어떤 바닥도 끊는 가장 귀한 카드
      winners += 2.6;
      continue;
    }
    const p = power(c, reversed);
    if (!ranks.has(rankOf(c))) weak += (12 - p) / 12;
    ranks.add(rankOf(c));
    if (p >= 11) winners += p === 12 ? 1 : 0.5;
    if (config.eightCut && rankOf(c) === RANK_8) winners += 0.6;
  }
  return -ranks.size * 1.0 - weak * 0.8 + winners * 0.7;
}

function playValue(state: RoundState, seat: number, p: Play): number {
  const cfg = state.config;
  const hand = state.hands[seat].filter((c) => !p.cards.includes(c));
  const revAfter = cfg.revolution && p.kind === 'group' && p.size >= 4 ? !state.revolution : state.revolution;
  let v = handScore(hand, revAfter, cfg);
  if (hand.length === 0) {
    // 반칙 마무리면 꼴찌 쪽 순위라 피함
    const foul =
      cfg.foulFinish &&
      (p.cards.some(isJoker) || hasRealRank(p, state.revolution ? 0 : RANK_2) || (cfg.eightCut && hasRealRank(p, RANK_8)));
    v = foul ? -50 : 200;
  }
  // 8 자르기는 다시 시작할 수 있어 이득
  if (cfg.eightCut && hasRealRank(p, RANK_8) && hand.length > 0) v += 0.8;
  // 빈 바닥에서는 많이 내는 패가 좋음
  if (!state.floor) v += p.size * 0.15;
  return v;
}

/** 휴리스틱으로 후보 행동에 점수를 매김(높을수록 좋음). 패스도 후보 */
export function scoredActions(state: RoundState, seat: number): { action: Action; score: number }[] {
  const hand = state.hands[seat];
  const plays = legalPlays(hand, state, state.config);
  const out: { action: Action; score: number }[] = plays.map((p) => ({ action: { type: 'play', seat, play: p }, score: playValue(state, seat, p) }));
  if (state.floor) {
    // 패스는 지금 손패 그대로. 남은 사람이 적고 내 손패가 많으면 조금 손해
    const left = state.places.filter((x) => x === null).length;
    out.push({ action: { type: 'pass', seat }, score: handScore(hand, isReversed(state), state.config) - (left <= 2 ? 0.6 : 0.2) });
  }
  return out.sort((a, b) => b.score - a.score);
}

/** 교환에서 돌려줄 카드: 가장 약한 카드(같은 숫자 묶음을 덜 깨도록 낱장 우선) */
export function chooseReturn(hand: readonly number[], count: number): number[] {
  const counts = new Map<number, number>();
  for (const c of hand) if (!isJoker(c)) counts.set(rankOf(c), (counts.get(rankOf(c)) ?? 0) + 1);
  const singles = hand.filter((c) => !isJoker(c) && counts.get(rankOf(c)) === 1);
  const pick = weakestCards(singles, count);
  if (pick.length < count) {
    const rest = hand.filter((c) => !pick.includes(c));
    pick.push(...weakestCards(rest, count - pick.length));
  }
  return pick.sort((a, b) => a - b);
}

/** 공개 정보로 남의 손패를 무작위로 채운 판 */
export function determinize(state: RoundState, seat: number, played: readonly number[], rand: () => number): RoundState {
  const known = new Set<number>([...state.hands[seat], ...played]);
  const unseen: number[] = [];
  for (let c = 0; c < DECK_SIZE; c++) if (!known.has(c)) unseen.push(c);
  for (let i = unseen.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [unseen[i], unseen[j]] = [unseen[j], unseen[i]];
  }
  let k = 0;
  const hands = state.hands.map((h, i) => (i === seat ? h.slice() : unseen.slice(k, (k += h.length))));
  return { ...state, hands };
}

/** 굴리기용 빠른 정책(보통과 같은 휴리스틱) */
function rolloutAction(state: RoundState): Action {
  if (state.phase === 'exchange') {
    const e = state.exchanges.find((x) => x.returned === null)!;
    return { type: 'exchange', seat: e.rich, cards: chooseReturn(state.hands[e.rich], e.count) };
  }
  return scoredActions(state, state.turn)[0].action;
}

function rollout(state: RoundState, seat: number): number {
  let s = state;
  for (let guard = 0; s.phase !== 'done' && guard < 400; guard++) {
    if (s.places[seat] !== null) break;
    s = applyAction(s, rolloutAction(s)).state;
  }
  return s.places[seat] ?? s.n;
}

export interface AiInput {
  state: RoundState;
  seat: number;
  difficulty: Difficulty;
  /** 이미 나온 카드(어려움의 손패 추정용) */
  played: number[];
  seed: number;
}

/** AI 의 행동 하나 */
export function chooseAction({ state, seat, difficulty, played, seed }: AiInput): Action {
  const rand = mulberry32(seed);
  if (state.phase === 'exchange') {
    const e = state.exchanges.find((x) => x.rich === seat && x.returned === null);
    if (!e) throw new Error('교환할 차례가 아님');
    return { type: 'exchange', seat, cards: chooseReturn(state.hands[seat], e.count) };
  }
  const ranked = scoredActions(state, seat);
  if (difficulty === 'easy') {
    const top = ranked.slice(0, Math.min(4, ranked.length));
    return top[Math.floor(rand() * top.length)].action;
  }
  if (difficulty === 'normal' || ranked.length === 1) return ranked[0].action;
  // 어려움: 상위 후보마다 무작위로 채운 판을 끝까지 굴려 평균 순위가 가장 좋은 행동
  const cands = ranked.slice(0, 5);
  const samples = 12;
  let best = cands[0].action;
  let bestAvg = Infinity;
  for (const c of cands) {
    let sum = 0;
    for (let i = 0; i < samples; i++) {
      const d = determinize(state, seat, played, rand);
      sum += rollout(applyAction(d, c.action).state, seat);
    }
    const avg = sum / samples;
    if (avg < bestAvg - 1e-9) {
      bestAvg = avg;
      best = c.action;
    }
  }
  return best;
}

/** 시험용: 지금 바닥에서 이 패를 낼 수 있는 손패인지 */
export function canAct(hand: readonly number[], field: Field, config: RuleConfig): boolean {
  return field.floor !== null || legalPlays(hand, field, config).length > 0;
}
