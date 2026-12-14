// 카드 번호와 덱, 나누기. 카드 번호는 동결 계약(CLAUDE.md): id = rank * 4 + suit (0~51), 조커 52, 53
// rank 0~12 = 3 4 5 6 7 8 9 10 J Q K A 2 (보통 세기 순서), suit 0~3 = ♣ ♦ ♥ ♠

export const JOKER_A = 52;
export const JOKER_B = 53;
export const DECK_SIZE = 54;
/** 조커만으로 된 패의 rank (낱장 조커, 조커 2장 묶음) */
export const JOKER_RANK = 13;

export const RANK_3 = 0;
export const RANK_8 = 5;
export const RANK_J = 8;
export const RANK_2 = 12;

export const SUIT_CLUB = 0;
export const SUIT_DIAMOND = 1;
export const SUIT_HEART = 2;
export const SUIT_SPADE = 3;

/** ♦3 (첫 판 시작 카드) */
export const DIAMOND_3 = RANK_3 * 4 + SUIT_DIAMOND;
/** ♠3 (스페이드 3 반격) */
export const SPADE_3 = RANK_3 * 4 + SUIT_SPADE;

export const RANK_LABELS = ['3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A', '2'] as const;
export const SUIT_SYMBOLS = ['♣', '♦', '♥', '♠'] as const;

export function isJoker(card: number): boolean {
  return card >= 52;
}

/** 카드의 rank (조커는 JOKER_RANK) */
export function rankOf(card: number): number {
  return card >= 52 ? JOKER_RANK : card >> 2;
}

/** 카드의 suit (조커는 -1) */
export function suitOf(card: number): number {
  return card >= 52 ? -1 : card & 3;
}

export function cardId(rank: number, suit: number): number {
  return rank * 4 + suit;
}

/** 화면 표시용 이름. 예: ♦3, ♥10, 조커 */
export function cardLabel(card: number): string {
  if (isJoker(card)) return '조커';
  return SUIT_SYMBOLS[suitOf(card)] + RANK_LABELS[rankOf(card)];
}

/** 0~53 순서의 새 덱 */
export function newDeck(): number[] {
  return Array.from({ length: DECK_SIZE }, (_, i) => i);
}

/** Fisher-Yates 섞기. rand 는 [0, 1) 을 내는 함수 */
export function shuffle(deck: readonly number[], rand: () => number): number[] {
  const a = deck.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/**
 * 덱 순서대로 한 장씩 나눔. i 번째 카드는 (firstSeat + i) % n 자리로 감.
 * 그래서 firstSeat 부터 (54 % n) 자리가 1장씩 더 받음. 손패 배열은 받은 순서 그대로 둠(교환의 동점 고르기에 씀)
 */
export function dealHands(deck: readonly number[], n: number, firstSeat: number): number[][] {
  const hands: number[][] = Array.from({ length: n }, () => []);
  deck.forEach((card, i) => hands[(firstSeat + i) % n].push(card));
  return hands;
}

/** 화면 정렬용 비교(보통 세기 순서, 같은 숫자는 무늬 순서, 조커는 끝) */
export function compareCards(a: number, b: number): number {
  return a - b;
}

/** 손패를 화면 순서로 정렬한 복사본 */
export function sortedHand(hand: readonly number[]): number[] {
  return hand.slice().sort(compareCards);
}
