// 패 모양과 이기는 조건(RULES.md 3절, 4.1, 4.2)과 무늬 묶기, 스페이드 3 반격(7절)
import { JOKER_RANK, SPADE_3, isJoker, rankOf, suitOf } from './cards';
import type { RuleConfig } from './rules';

export type PlayKind = 'single' | 'group' | 'stair';

/**
 * 패 하나(동결 계약). cards 는 오름차순.
 * rank: 낱장과 묶음은 그 숫자(조커만이면 JOKER_RANK), 계단은 가장 낮은 칸.
 * suits: 실제 카드 무늬의 비트 집합(조커는 넣지 않음)
 */
export interface Play {
  kind: PlayKind;
  cards: number[];
  rank: number;
  size: number;
  suits: number;
}

/** 바닥 상태 중 패 판정에 쓰는 부분 */
export interface Field {
  floor: Play | null;
  revolution: boolean;
  jBack: boolean;
  /** 무늬 묶기로 묶인 무늬 비트(없으면 null) */
  lock: number | null;
}

export function popcount(mask: number): number {
  let n = 0;
  for (let m = mask; m; m &= m - 1) n++;
  return n;
}

function suitBits(cards: readonly number[]): number {
  let m = 0;
  for (const c of cards) if (!isJoker(c)) m |= 1 << suitOf(c);
  return m;
}

function makePlay(kind: PlayKind, cards: number[], rank: number): Play {
  const sorted = cards.slice().sort((a, b) => a - b);
  return { kind, cards: sorted, rank, size: sorted.length, suits: suitBits(sorted) };
}

/** 카드 번호가 모두 0~53 이고 겹치지 않는지 */
export function validCards(cards: readonly number[]): boolean {
  if (cards.length === 0) return false;
  const seen = new Set<number>();
  for (const c of cards) {
    if (!Number.isInteger(c) || c < 0 || c > 53 || seen.has(c)) return false;
    seen.add(c);
  }
  return true;
}

/** 카드 묶음을 그 모양으로 읽는 모든 방법. 계단은 조커 위치에 따라 여러 개, 안 되면 빈 배열 */
export function interpretPlays(cards: readonly number[], kind: PlayKind, config: RuleConfig): Play[] {
  if (!validCards(cards)) return [];
  const reals = cards.filter((c) => !isJoker(c));
  const jokers = cards.length - reals.length;
  if (kind === 'single') {
    return cards.length === 1 ? [makePlay('single', [...cards], rankOf(cards[0]))] : [];
  }
  if (kind === 'group') {
    if (cards.length < 2) return [];
    if (reals.length === 0) return [makePlay('group', [...cards], JOKER_RANK)];
    const r = rankOf(reals[0]);
    if (reals.some((c) => rankOf(c) !== r)) return [];
    return [makePlay('group', [...cards], r)];
  }
  // 계단
  const len = cards.length;
  if (!config.stairs || len < 3 || reals.length === 0) return [];
  const suit = suitOf(reals[0]);
  if (reals.some((c) => suitOf(c) !== suit)) return [];
  const ranks = reals.map(rankOf);
  if (new Set(ranks).size !== ranks.length) return [];
  const lo = Math.min(...ranks);
  const hi = Math.max(...ranks);
  if (hi - lo + 1 > len || jokers !== len - reals.length) return [];
  const out: Play[] = [];
  for (let low = Math.max(0, hi - len + 1); low <= Math.min(lo, 13 - len); low++) {
    out.push(makePlay('stair', [...cards], low));
  }
  return out;
}

/** 혁명과 J 백 중 하나만 걸렸으면 숫자 세기가 뒤집힘 */
export function isReversed(field: Pick<Field, 'revolution' | 'jBack'>): boolean {
  return field.revolution !== field.jBack;
}

/** 무늬 묶기에서 그 패가 채울 수 있는 무늬 칸 수 */
function suitSlots(play: Play): number {
  return play.kind === 'group' ? play.size : 1;
}

function fitsLock(lock: number, play: Play): boolean {
  return popcount(lock | play.suits) <= suitSlots(play);
}

/** 스페이드 3 반격인지(바닥이 조커 낱장이고 ♠3 낱장) */
export function isSpade3Counter(play: Play, field: Field, config: RuleConfig): boolean {
  const f = field.floor;
  return (
    config.spade3 &&
    f !== null &&
    f.kind === 'single' &&
    f.rank === JOKER_RANK &&
    play.kind === 'single' &&
    play.cards[0] === SPADE_3
  );
}

/** 지금 바닥에 이 패를 낼 수 있는지 */
export function canBeat(play: Play, field: Field, config: RuleConfig): boolean {
  const f = field.floor;
  if (!f) return true;
  if (play.kind !== f.kind || play.size !== f.size) return false;
  // 조커 낱장과 조커 2장 묶음은 스페이드 3 반격 말고는 이길 수 없음. 반격은 무늬 묶기와 상관없음 [구현 결정]
  if (f.rank === JOKER_RANK) return isSpade3Counter(play, field, config);
  if (field.lock !== null && !fitsLock(field.lock, play)) return false;
  if (play.rank === JOKER_RANK) return true;
  return isReversed(field) ? play.rank < f.rank : play.rank > f.rank;
}

/** 이 패를 낸 뒤의 무늬 묶기 상태 */
export function lockAfter(field: Field, play: Play, config: RuleConfig): number | null {
  if (!config.suitLock || !field.floor) return null;
  if (field.lock !== null) return field.lock | play.suits;
  const u = field.floor.suits | play.suits;
  return popcount(u) <= suitSlots(play) ? u : null;
}

/** 실제 카드(조커 아님) 중 그 숫자가 들어 있는지 */
export function hasRealRank(play: Play, rank: number): boolean {
  return play.cards.some((c) => !isJoker(c) && rankOf(c) === rank);
}

/** 손패로 만들 수 있는 모든 패(바닥과 상관없이). 조커 2장은 같은 역할이라 낮은 번호부터 씀 */
export function formablePlays(hand: readonly number[], config: RuleConfig): Play[] {
  const out: Play[] = [];
  const jokers = hand.filter(isJoker).sort((a, b) => a - b);
  const reals = hand.filter((c) => !isJoker(c)).sort((a, b) => a - b);

  for (const c of reals) out.push(makePlay('single', [c], rankOf(c)));
  if (jokers.length) out.push(makePlay('single', [jokers[0]], JOKER_RANK));

  const byRank: number[][] = Array.from({ length: 13 }, () => []);
  for (const c of reals) byRank[rankOf(c)].push(c);
  for (let r = 0; r < 13; r++) {
    const b = byRank[r];
    for (let mask = 1; mask < 1 << b.length; mask++) {
      const picked = b.filter((_, i) => mask & (1 << i));
      for (let k = 0; k <= jokers.length; k++) {
        if (picked.length + k >= 2) out.push(makePlay('group', [...picked, ...jokers.slice(0, k)], r));
      }
    }
  }
  if (jokers.length === 2) out.push(makePlay('group', jokers.slice(), JOKER_RANK));

  if (config.stairs) {
    for (let s = 0; s < 4; s++) {
      const have = Array.from({ length: 13 }, (_, r) => reals.includes(r * 4 + s));
      for (let len = 3; len <= 13; len++) {
        for (let low = 0; low + len <= 13; low++) {
          const picked: number[] = [];
          for (let r = low; r < low + len; r++) if (have[r]) picked.push(r * 4 + s);
          const missing = len - picked.length;
          if (picked.length === 0 || missing > jokers.length) continue;
          out.push(makePlay('stair', [...picked, ...jokers.slice(0, missing)], low));
        }
      }
    }
  }
  return out;
}

/** 지금 바닥에 낼 수 있는 패 목록 */
export function legalPlays(hand: readonly number[], field: Field, config: RuleConfig): Play[] {
  return formablePlays(hand, config).filter((p) => canBeat(p, field, config));
}

/**
 * 서버와 같은 판정: 보낸 카드와 모양으로 낼 패를 정함. 지금 낼 수 없으면 null.
 * 계단의 조커 위치가 여러 가지면 low 로 고르고, low 가 없으면 지금 세기로 가장 센 쪽
 */
export function resolvePlay(
  cards: readonly number[],
  kind: PlayKind,
  low: number | null,
  field: Field,
  config: RuleConfig,
): Play | null {
  const cands = interpretPlays(cards, kind, config).filter((p) => canBeat(p, field, config));
  if (cands.length === 0) return null;
  if (kind === 'stair' && low !== null) return cands.find((p) => p.rank === low) ?? null;
  const rev = isReversed(field);
  return cands.reduce((best, p) => ((rev ? p.rank < best.rank : p.rank > best.rank) ? p : best));
}

/** 같은 패인지(모양, 카드, rank, size, suits) */
export function samePlay(a: Play, b: Play): boolean {
  return (
    a.kind === b.kind &&
    a.rank === b.rank &&
    a.size === b.size &&
    a.suits === b.suits &&
    a.cards.length === b.cards.length &&
    a.cards.every((c, i) => c === b.cards[i])
  );
}
