// 화면 도우미(순수 함수). 낼 수 있는 조합만 고르게 하기, 패 이름, 사건 문구
import { SUIT_SYMBOLS, cardLabel, isJoker } from './cards';
import type { Play } from './play';
import type { GameEvent } from './round';

/** 조커 두 장은 같은 역할이라 실제 카드와 조커 장수로 비교함 */
function cardsKey(cards: readonly number[]): string {
  const reals = cards.filter((c) => !isJoker(c)).sort((a, b) => a - b);
  return reals.join(',') + '|' + (cards.length - reals.length);
}

/** 고른 카드가 이 패에 들어갈 수 있는지(조커는 장수로) */
function fitsIn(selected: readonly number[], play: Play): boolean {
  let jokers = play.cards.filter(isJoker).length;
  for (const c of selected) {
    if (isJoker(c)) {
      if (jokers-- <= 0) return false;
    } else if (!play.cards.includes(c)) {
      return false;
    }
  }
  return true;
}

/** 지금 고른 카드에 더해도 낼 수 있는 패가 남는 카드(고른 카드 포함) */
export function selectableCards(hand: readonly number[], selected: readonly number[], plays: readonly Play[]): Set<number> {
  const out = new Set<number>(selected);
  const handJokers = hand.filter(isJoker);
  for (const p of plays) {
    if (!fitsIn(selected, p)) continue;
    for (const c of p.cards) if (!isJoker(c)) out.add(c);
    // 패에 조커가 있으면 손패의 조커(아직 안 고른 것)도 고를 수 있음
    const need = p.cards.filter(isJoker).length - selected.filter(isJoker).length;
    if (need > 0) for (const j of handJokers) out.add(j);
  }
  return out;
}

/** 고른 카드 그대로 낼 수 있는 패(해석이 여러 가지면 여러 개) */
export function playsForSelection(selected: readonly number[], plays: readonly Play[]): Play[] {
  if (selected.length === 0) return [];
  const key = cardsKey(selected);
  return plays.filter((p) => cardsKey(p.cards) === key);
}

const KIND_LABELS: Record<Play['kind'], string> = { single: '낱장', group: '묶음', stair: '계단' };

export function kindLabel(kind: Play['kind']): string {
  return KIND_LABELS[kind];
}

/** 패 이름. 예: ♥5 ♥6 ♥7 계단 */
export function playLabel(play: Play): string {
  return play.cards.map(cardLabel).join(' ') + ' ' + KIND_LABELS[play.kind];
}

/** 무늬 묶기 표시. 예: ♥♠ */
export function suitsLabel(mask: number): string {
  return SUIT_SYMBOLS.filter((_, i) => mask & (1 << i)).join('');
}

/** 사건 한 줄 문구 */
export function describeEvent(ev: GameEvent | { type: string; [k: string]: unknown }, names: readonly string[]): string {
  const who = (seat: unknown) => names[seat as number] ?? `${(seat as number) + 1}번`;
  const e = ev as Record<string, any>;
  switch (e.type) {
    case 'play':
      return `${who(e.seat)}: ${e.play ? playLabel(e.play) : (e.cards as number[]).map(cardLabel).join(' ')}`;
    case 'pass':
      return `${who(e.seat)} 패스`;
    case 'clear':
      if (e.reason === 'eight') return `8 자르기, ${who(e.leader)} 부터 다시 시작`;
      if (e.reason === 'spade3') return `스페이드 3 반격, ${who(e.leader)} 부터 다시 시작`;
      return `바닥 정리, ${who(e.leader)} 부터 시작`;
    case 'revolution':
      return e.on ? '혁명! 숫자 세기가 뒤집힘' : '혁명 해제, 원래 세기로';
    case 'jBack':
      return 'J 백! 바닥 정리까지 세기가 뒤집힘';
    case 'lock':
      return `무늬 묶기 ${suitsLabel(e.suits)}`;
    case 'out':
      return e.foul ? `${who(e.seat)} 반칙 마무리, ${e.place}등` : `${who(e.seat)} ${e.place}등으로 나감`;
    case 'fall':
      return `대부호 몰락! ${who(e.seat)} ${e.place}등`;
    case 'roundEnd':
      return '판 끝';
    case 'deal':
      return `${e.round}판 시작`;
    case 'exchange':
      return `${who(e.seat)} 카드를 돌려줌`;
    case 'leave':
      return `${who(e.seat)} 나감(자동 패스)`;
    case 'sessionEnd':
      return '인원이 모자라 세션 끝';
    default:
      return '';
  }
}
